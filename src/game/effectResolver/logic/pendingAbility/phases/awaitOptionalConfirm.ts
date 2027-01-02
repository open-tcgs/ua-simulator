import { hasSufficientTargetCandidates } from '../../confirmAbilityTargets/targetSelectionPreflight';
import { isUnderMoveChoice } from '../../../queries/resolveUnderMoveTargets';
import { GameState, PendingAbility } from '@core-types';
import { ResolutionResult } from '../../../types';
import { finishCurrentAndTryNext } from '../utils';
import { isInteractiveAction } from '../../interactiveActions';
import { findCardById, getValidTargetsForAction } from '../../../queries';
import { runPreValidation } from '../../triggerAbility/preValidation';
import { payCost } from '../../../mutators/payCost';
import { markAbilityUsed } from '../../../mutators/markAbilityUsed';
import { hasActionField } from '../../../queries/actionLike';
import {
  hasExplicitZeroTargetMinimum,
  keepsInitialSelectionPrompt,
} from '../../../queries/targetSelectionMinimum';
import { conditionsMet } from '../../../queries/conditions';
import { advanceOptionalFallback } from '../optionalFallback';
import { defersExplicitTriggerUse } from '../explicitTriggerUse';
import { optionalRaidAttachmentUse } from '../optionalRaidAttachmentUse';

import { recordActivateMainHistoryIfRequired } from './checkPreamble';
import { recordAcceptedTrigger } from '../../triggerAbility/lifeTriggerActivationHistory';

function hasInteractiveCost(
  cost: NonNullable<NonNullable<PendingAbility['ability']>['cost']>,
): boolean {
  return !!(
    cost.discardRestrictions ||
    cost.placeFromHandToSideline ||
    cost.sidelineTarget ||
    typeof cost.removeFromSidelineToRemoval === 'object' ||
    cost.restTarget ||
    cost.returnToHand ||
    cost.detachFromUnder
  );
}

function shouldPromptForOptionalConfirm(pending: PendingAbility): boolean {
  const { ability } = pending;
  const isExplicitActivation = ability.timing === 'activateMain';
  const hasInteractiveActions = ability.actions.some(isInteractiveAction);
  const hasDeferredNonInteractiveCost = !!(ability.cost && !hasInteractiveCost(ability.cost));

  return (
    !isExplicitActivation &&
    (ability.confirmOptionalBeforeActions ||
      !!ability.optionalFallback ||
      !hasInteractiveActions ||
      hasDeferredNonInteractiveCost)
  );
}

function payDeferredOptionalCost(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
): ResolutionResult | false | void {
  if (
    !pending.ability.optional ||
    !pending.ability.cost ||
    pending.costPaid ||
    hasInteractiveCost(pending.ability.cost)
  ) {
    return;
  }

  const result = payCost(
    G,
    pending.ability.cost,
    pending.sourceCardId,
    activePlayerId,
    undefined,
    false,
  );
  if (!result) {
    finishCurrentAndTryNext(G, activePlayerId);
    return false;
  }
  if (typeof result === 'object' && 'status' in result) {
    return result;
  }

  pending.costPaid = true;
  if (pending.activationWaiverId) recordActivateMainHistoryIfRequired(G, pending, activePlayerId);
  markAbilityUsed(G, pending.ability, activePlayerId);
}

/**
 * Phase: AWAITING_OPTIONAL_CONFIRM
 * Handles user opt-in for optional abilities.
 *
 * If the ability is optional and hasn't been confirmed yet:
 * - Skips if no targets for a mandatory-looking optional ability.
 * - Shows Yes/No prompt for non-interactive optional abilities.
 *
 * Finally, initializes the activeResolution state and transitions to CHOOSING_BRANCH.
 */
function isChoiceTargetAction(action: PendingAbility['ability']['actions'][number]): boolean {
  if (!hasActionField(action, 'target')) return false;
  return (
    action.target === 'choice' ||
    action.target === 'opponentChoice' ||
    action.target === 'opponentDecision'
  );
}

/** Check a sole paid continuation before offering its optional activation. */
function hasUnavailablePaidContinuation(
  G: GameState,
  pending: PendingAbility,
  playerId: string,
): boolean {
  const { ability, sourceCardId } = pending;
  const soleChoice = ability.choices?.length === 1 ? ability.choices[0] : undefined;
  if (ability.actions.length !== 0 || !soleChoice?.cost) return false;
  // Availability is not an ability condition: payment can consume the last eligible card.
  return (
    !conditionsMet(G, soleChoice, sourceCardId, playerId, pending.context) ||
    !payCost(G, soleChoice.cost, sourceCardId, playerId, undefined, true)
  );
}

function needsOptionalTargetPreflight(ability: PendingAbility['ability']): boolean {
  // Raid can still add itself to hand when no Raid is legal.
  return !!ability.optional && !(ability.timing === 'onTrigger' && ability.triggerType === 'raid');
}

function hasUnavailableRemovalApPayment(
  G: GameState,
  pending: PendingAbility,
  playerId: string,
): boolean {
  const { ability, sourceCardId, costPaid } = pending;
  const ap = ability.cost?.ap;
  return (
    ability.timing === 'onRemoved' &&
    !!ap &&
    !costPaid &&
    !payCost(G, { ap }, sourceCardId, playerId, undefined, true)
  );
}

/** Skip optional abilities whose initial payment or required target is unavailable. */
function shouldSkipOptional(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
): boolean {
  const { ability } = pending;
  if (!needsOptionalTargetPreflight(ability)) return false;

  if (
    hasUnavailableRemovalApPayment(G, pending, activePlayerId) ||
    hasUnavailablePaidContinuation(G, pending, activePlayerId)
  ) {
    return true;
  }

  const firstInteractiveIndex = ability.actions.findIndex(isInteractiveAction);
  // Prior automatic actions (e.g. draw) make the optional worth offering, or no interactive actions
  if (firstInteractiveIndex !== 0) return false;

  const firstInteractive = ability.actions[0];
  // A gated first action says nothing about a later branch's available targets.
  if (!conditionsMet(G, firstInteractive, pending.sourceCardId, activePlayerId, pending.context)) {
    return false;
  }
  if (!isChoiceTargetAction(firstInteractive)) {
    return false;
  }

  // "Up to N" interactive actions remain legal with zero targets.
  if (
    !isUnderMoveChoice(firstInteractive) &&
    (keepsInitialSelectionPrompt(pending) ||
      hasExplicitZeroTargetMinimum(firstInteractive, ability))
  ) {
    return false;
  }

  const validTargets = getValidTargetsForAction(
    G,
    firstInteractive,
    activePlayerId,
    pending.sourceCardId,
    pending.context,
  );

  return !hasSufficientTargetCandidates(G, firstInteractive, pending, validTargets);
}

/**
 * Initializes the G.activeResolution state with the current pending ability's details.
 */
function initializeResolution(G: GameState, pending: PendingAbility, activePlayerId: string): void {
  const { ability } = pending;
  G.activeResolution = {
    ...G.activeResolution,
    ability: { ...ability },
    sourceCardId: pending.sourceCardId,
    playerId: activePlayerId,
    context: pending.context,
    targets: [],
    pendingActions: [...ability.actions],
    savedActionResults: pending.context?.carriedActionResults
      ? { ...pending.context.carriedActionResults }
      : undefined,
    actionIndex: 0,
    nestedCount: 0,
    phase: 'AWAITING_OPTIONAL_CONFIRM', // Ensure phase is set if being called for first time
  };
}

function shouldAwaitManualOptionalConfirmation(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
): boolean {
  return Boolean(
    pending.ability.optional &&
    !G.activeResolution!.ability &&
    !pending.context?.preconfirmedOptional &&
    !shouldSkipOptional(G, pending, activePlayerId) &&
    shouldPromptForOptionalConfirm(pending),
  );
}

function validateAcceptedLifeRaid(
  G: GameState,
  pending: PendingAbility,
  playerId: string,
): boolean {
  const { ability } = pending;
  if (
    ability.timing !== 'onTrigger' ||
    ability.triggerType !== 'raid' ||
    !ability.optional ||
    !ability.confirmOptionalBeforeActions
  )
    return true;
  const card = findCardById(G, pending.sourceCardId);
  // Once accepted, retain the standard Raid/hand outcomes and check targets now.
  return (
    !!card &&
    runPreValidation(G, card, { ...ability, optional: false }, playerId, 'onTrigger').valid
  );
}

function recordOptionalAcceptance(G: GameState, pending: PendingAbility, playerId: string): void {
  recordAcceptedTrigger(G, pending, playerId);
  if (defersExplicitTriggerUse(pending) || optionalRaidAttachmentUse(pending) === 'accept') {
    markAbilityUsed(G, pending.ability, playerId);
  }
}

/** Offers confirmation when required and advances accepted abilities to branch selection. */
export function handleAwaitOptionalConfirm(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  _currentCount: number,
): ResolutionResult | void {
  if (pending.ability.optional && shouldSkipOptional(G, pending, activePlayerId)) {
    if (advanceOptionalFallback(G, pending)) return;
    finishCurrentAndTryNext(G, activePlayerId);
    return;
  }

  if (shouldAwaitManualOptionalConfirmation(G, pending, activePlayerId)) {
    initializeResolution(G, pending, activePlayerId);
    return {
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
      playerId: activePlayerId,
    };
  }

  // 2. Initialize ability resolution state if not already done
  if (!G.activeResolution!.ability) {
    initializeResolution(G, pending, activePlayerId);
  }

  recordOptionalAcceptance(G, pending, activePlayerId);
  if (!validateAcceptedLifeRaid(G, pending, activePlayerId)) {
    finishCurrentAndTryNext(G, activePlayerId);
    return;
  }

  const costResult = payDeferredOptionalCost(G, pending, activePlayerId);
  if (costResult === false) {
    return;
  }
  if (costResult && typeof costResult === 'object') {
    return costResult;
  }

  // 3. Transition to next phase
  G.activeResolution!.phase = 'CHOOSING_BRANCH';
}

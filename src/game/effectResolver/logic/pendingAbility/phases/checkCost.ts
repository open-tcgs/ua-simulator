import { hasSufficientTargetCandidates } from '../../confirmAbilityTargets/targetSelectionPreflight';
import { isUnderMoveChoice } from '../../../queries/resolveUnderMoveTargets';
import { GameState, PendingAbility, AbilityCost } from '@core-types';
import { ResolutionResult } from '../../../types';
import {
  canAffordCost,
  getPlayerField,
  getValidTargetsForAction,
  resolveDynamicCount,
} from '../../../queries';
import {
  getCurrentRestTargetGroup,
  getCurrentRestTargetGroupIndex,
  getValidRestCostTargets,
} from '../../../queries/restTargetCost';
import { getDetachFromUnderCandidates } from '../../../queries/detachFromUnderCost';
import {
  getValidSidelineRemovalCostCards,
  getValidSidelineTargetCostCards,
  isInteractiveSidelineRemovalCost,
} from '../../../queries/targetedCost';
import {
  hasExplicitZeroTargetMinimum,
  keepsInitialSelectionPrompt,
} from '../../../queries/targetSelectionMinimum';
import { isInteractiveAction } from '../../interactiveActions';
import { finishCurrentAndTryNext } from '../utils';
import { getReturnToHandCostTargets } from '../../../queries/returnToHandCost';
import { payCost } from '../../../mutators/payCost';
import { markAbilityUsed } from '../../../mutators/markAbilityUsed';
import { reviseResolutionDecision } from '../../resolutionDecision';
import { matchesHandToSidelineRestrictions } from '../../../queries/handToSidelineEnergy';

const COST_PAYMENT_SKIPPED = 'COST_PAYMENT_SKIPPED';

/**
 * Phase: CHECKING_COST
 * Handles interactive cost validation (e.g. discarding cards).
 *
 * If interaction is needed, returns WAITING_FOR_INPUT.
 * If cost is paid or not needed, transitions to CHECKING_PREAMBLE and returns void.
 */
function getValidInteractiveTargets(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
): string[] {
  const { ability } = pending;
  const cost = ability?.cost;
  if (!cost) return [];

  if (cost.sidelineTarget) {
    const field = getPlayerField(G, activePlayerId);
    return getValidSidelineTargetCostCards(G, field, cost, pending.sourceCardId).map(
      (card) => card.gameCardId,
    );
  }

  if (isInteractiveSidelineRemovalCost(cost)) {
    const field = getPlayerField(G, activePlayerId);
    return getValidSidelineRemovalCostCards(G, field, cost, pending.sourceCardId).map(
      (card) => card.gameCardId,
    );
  }

  // Hand-based interactive costs (discard/place to sideline)
  if (cost.discardRestrictions || cost.placeFromHandToSideline) {
    return getHandInteractiveTargets(G, activePlayerId, pending.sourceCardId, cost);
  }

  // Field-based interactive costs (restTarget)
  if (cost.restTarget) {
    return getRestInteractiveTargets(G, pending, activePlayerId, cost);
  }

  // Field-based interactive costs (returnToHand)
  if (cost.returnToHand) {
    return getReturnToHandInteractiveTargets(G, pending, activePlayerId, cost);
  }

  // Under-card based interactive costs (detachFromUnder)
  if (cost.detachFromUnder) {
    return getDetachFromUnderInteractiveTargets(G, pending, activePlayerId, cost);
  }

  return [];
}

function getHandInteractiveTargets(
  G: GameState,
  activePlayerId: string,
  sourceCardId: string,
  cost: AbilityCost,
): string[] {
  if (
    cost.placeFromHandToSideline &&
    cost.dynamicSidelineCount &&
    Math.max(0, resolveDynamicCount(G, activePlayerId, cost.dynamicSidelineCount, sourceCardId)) ===
      0
  ) {
    return [];
  }

  const field = getPlayerField(G, activePlayerId);
  return field.hand
    .filter((c) =>
      matchesHandToSidelineRestrictions(
        G,
        c,
        cost.discardRestrictions,
        sourceCardId,
        activePlayerId,
      ),
    )
    .map((c) => c.gameCardId);
}

function getRestInteractiveTargets(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  cost: AbilityCost,
): string[] {
  const field = getPlayerField(G, activePlayerId);
  return getValidRestCostTargets(G, field, cost, pending.sourceCardId);
}

function getReturnToHandInteractiveTargets(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  cost: AbilityCost,
): string[] {
  const field = getPlayerField(G, activePlayerId);
  return getReturnToHandCostTargets(G, field, cost, pending.sourceCardId, activePlayerId).targets;
}

function getDetachFromUnderInteractiveTargets(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  cost: AbilityCost,
): string[] {
  if (!cost.detachFromUnder) return [];
  return getDetachFromUnderCandidates(
    G,
    cost.detachFromUnder,
    pending.sourceCardId,
    activePlayerId,
  ).map((entry) => entry.card.gameCardId);
}

function shouldSkipOptionalDueToNoFollowUpTargets(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
): boolean {
  if (!pending.ability.optional) return false;
  if (keepsInitialSelectionPrompt(pending)) return false;

  const firstInteractiveIndex = pending.ability.actions.findIndex(isInteractiveAction);
  if (firstInteractiveIndex < 0) return false;
  const firstInteractiveAction = pending.ability.actions[firstInteractiveIndex];

  // Prior automatic actions (e.g. draw) still make the optional worth offering
  // even when the later interactive step currently has no legal targets.
  if (firstInteractiveIndex > 0) {
    return false;
  }

  // A reveal-to-play ability deliberately opens its deck window before the
  // optional playLookedCards step. The window is not open during cost
  // preflight, so target discovery cannot be used to decide that the ability
  // has no follow-up target yet.
  if (
    firstInteractiveAction.type === 'playLookedCards' &&
    pending.ability.actions.some((action) => action.type === 'lookAtTopDeck')
  ) {
    return false;
  }

  // "Up to N" interactive actions remain legal with zero targets.
  if (
    !isUnderMoveChoice(firstInteractiveAction) &&
    hasExplicitZeroTargetMinimum(firstInteractiveAction, pending.ability)
  ) {
    return false;
  }

  const validTargets = getValidTargetsForAction(
    G,
    firstInteractiveAction,
    activePlayerId,
    pending.sourceCardId,
    pending.context,
  );

  return !hasSufficientTargetCandidates(G, firstInteractiveAction, pending, validTargets);
}

export function handleCheckCost(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  currentCount: number,
): ResolutionResult | void {
  const { ability } = pending;

  if (pending.costPaid || !ability) {
    G.activeResolution!.phase = 'CHECKING_PREAMBLE';
    return;
  }

  if (!G.activeResolution?.isPayingCost) {
    const result = startCostPaymentIfNeeded(G, pending, activePlayerId, currentCount);
    if (result === COST_PAYMENT_SKIPPED) return;
    if (result) return result;
  }

  G.activeResolution!.phase = 'CHECKING_PREAMBLE';
}

function startCostPaymentIfNeeded(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  currentCount: number,
): ResolutionResult | typeof COST_PAYMENT_SKIPPED | void {
  if (shouldSkipOptionalDueToNoFollowUpTargets(G, pending, activePlayerId)) {
    finishCurrentAndTryNext(G, activePlayerId);
    return COST_PAYMENT_SKIPPED;
  }

  const validTargets = getValidInteractiveTargets(G, pending, activePlayerId);
  if (validTargets.length === 0) {
    if (
      requiresSidelinePayment(pending.ability.cost) &&
      !canAffordCost(G, pending.ability.cost ?? {}, pending.sourceCardId, activePlayerId)
    ) {
      finishCurrentAndTryNext(G, activePlayerId);
      return COST_PAYMENT_SKIPPED;
    }
    const fallbackResult = payFallbackReturnToHandCostIfNeeded(G, pending, activePlayerId);
    if (fallbackResult === COST_PAYMENT_SKIPPED) return fallbackResult;
    if (fallbackResult) return fallbackResult;
    return;
  }

  const cost = pending.ability.cost;
  if (cost && !canAffordCost(G, cost, pending.sourceCardId, activePlayerId)) {
    finishCurrentAndTryNext(G, activePlayerId);
    return COST_PAYMENT_SKIPPED;
  }

  setActiveCostPaymentResolution(G, pending, activePlayerId, currentCount, validTargets);
  return { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget', playerId: activePlayerId };
}

function requiresSidelinePayment(cost: AbilityCost | undefined): boolean {
  return !!cost && (!!cost.sidelineSelf || !!cost.sidelineTarget);
}

function payFallbackReturnToHandCostIfNeeded(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
): ResolutionResult | typeof COST_PAYMENT_SKIPPED | void {
  const cost = pending.ability.cost;
  if (!cost?.returnToHand?.fallbackSelf) return;

  const result = payCost(G, cost, pending.sourceCardId, activePlayerId, undefined, false);
  if (!result) {
    finishCurrentAndTryNext(G, activePlayerId);
    return COST_PAYMENT_SKIPPED;
  }
  if (typeof result === 'object' && 'status' in result) {
    return result;
  }

  pending.costPaid = true;
  markAbilityUsed(G, pending.ability, activePlayerId);
}

function setActiveCostPaymentResolution(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  currentCount: number,
  validTargets: string[],
): void {
  const selectedCostTargets: string[] = [];
  const { ability, sourceCardId } = pending;
  const restGroup = ability.cost?.restTarget
    ? getCurrentRestTargetGroup(ability.cost, selectedCostTargets)
    : undefined;
  const restGroupIndex = ability.cost?.restTarget
    ? getCurrentRestTargetGroupIndex(ability.cost, selectedCostTargets)
    : undefined;

  G.activeResolution = {
    ...G.activeResolution,
    phase: 'CHECKING_COST',
    ability,
    sourceCardId,
    playerId: activePlayerId,
    targets: [],
    validTargets,
    actionIndex: 0,
    isPayingCost: true,
    costTargetGroupIndex: restGroupIndex,
    costTargetGroupLabel: restGroup?.label,
    lastActionResultCount: currentCount,
    pendingActions: ability.actions,
    context: pending.context,
    resolutionDecision: reviseResolutionDecision(G.activeResolution?.resolutionDecision),
  };
}

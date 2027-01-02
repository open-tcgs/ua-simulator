import { GameState, PendingAbility } from '@core-types';
import { ResolutionResult } from '../../../types';
import { finishCurrentAndTryNext } from '../utils';
import { checkAbilityPreamble } from '../../checkAbilityPreamble';
import { findCardById } from '../../../queries';
import { runPreValidation } from '../../triggerAbility/preValidation';
import { isCancellableEnergySelection } from '../../../queries/cancellableEnergySelection';
import { isOptionalAttackTargetForLineMove } from '../../../queries/optionalAttackTargetForLineMove';
import { defersOptionalTargetLimit } from '../../../queries/optionalTargetLimit';
import { isCancellableAttackSwap } from '../../../queries/swap';
import { commitActivationWaiver } from '../../../queries/activationWaiver';
import { defersExplicitTriggerUse } from '../explicitTriggerUse';
import { optionalRaidAttachmentUse } from '../optionalRaidAttachmentUse';

export function recordActivateMainHistoryIfRequired(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
): void {
  if (pending.ability.timing !== 'activateMain') return;

  commitActivationWaiver(G, pending);
  // Interactive costs can re-enter this phase; record one activation per pending ability.
  const alreadyRecorded = G.turnHistory.events.some(
    (event) =>
      event.type === 'abilityActivated' &&
      event.abilityId === pending.ability.id &&
      event.sourceCardId === pending.sourceCardId &&
      event.playerId === activePlayerId,
  );
  if (alreadyRecorded) return;

  G.turnHistory.events.push({
    type: 'abilityActivated',
    abilityId: pending.ability.id,
    playerId: activePlayerId,
    timing: 'activateMain',
    sourceCardId: pending.sourceCardId,
    originalCost: pending.originalCost ?? pending.ability.cost,
  });
}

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

function shouldDeferOptionalCost(pending: PendingAbility): boolean {
  return !!(
    pending.ability?.optional &&
    pending.ability.cost &&
    !pending.costPaid &&
    !hasInteractiveCost(pending.ability.cost)
  );
}

function allowsPostCostSidelinedSelf(pending: PendingAbility): boolean {
  return Boolean(
    pending.costPaid && (pending.ability?.cost?.sidelineSelf || pending.originalCost?.sidelineSelf),
  );
}

function getAdjustedTriggerZones(
  triggerZones: NonNullable<PendingAbility['ability']>['triggerZones'],
  allowPostCostSidelinedSelf: boolean,
): NonNullable<PendingAbility['ability']>['triggerZones'] {
  if (!allowPostCostSidelinedSelf) return undefined;
  return Array.from(
    new Set([...(triggerZones || (['frontLine', 'energyLine'] as const)), 'sidelined' as const]),
  );
}

function buildModifiedPreambleAbility(
  pending: PendingAbility,
  shouldDryRunPreamble: boolean,
  allowPostCostSidelinedSelf: boolean,
): NonNullable<PendingAbility['ability']> {
  const triggerZones = getAdjustedTriggerZones(
    pending.ability.triggerZones,
    allowPostCostSidelinedSelf,
  );
  // Final's zero-Life condition must still hold after the preceding group resolves.
  const useRevealConditions =
    pending.lifeTriggerWindow?.snapshotPreamble && pending.ability.triggerType !== 'final';
  return {
    ...pending.ability,
    ...(useRevealConditions ? { conditions: undefined } : {}),
    ...(shouldDryRunPreamble ? { cost: undefined } : {}),
    // An unpaid optional ability must still check whether another queued use spent its limit.
    ...(shouldDryRunPreamble && pending.costPaid
      ? { oncePerTurn: undefined, namedOPT: undefined }
      : {}),
    ...(triggerZones ? { triggerZones } : {}),
  };
}

function getPreambleAbility(pending: PendingAbility): {
  abilityForPreamble: NonNullable<PendingAbility['ability']>;
  shouldDryRunPreamble: boolean;
} | null {
  if (!pending.ability) {
    return null;
  }

  const shouldDryRunPreamble =
    Boolean(pending.costPaid && pending.ability.cost) || shouldDeferOptionalCost(pending);
  const allowPostCostSidelinedSelf = allowsPostCostSidelinedSelf(pending);

  if (
    !shouldDryRunPreamble &&
    !pending.lifeTriggerWindow?.snapshotPreamble &&
    !allowPostCostSidelinedSelf
  ) {
    return {
      abilityForPreamble: pending.ability,
      shouldDryRunPreamble,
    };
  }

  return {
    abilityForPreamble: buildModifiedPreambleAbility(
      pending,
      shouldDryRunPreamble,
      allowPostCostSidelinedSelf,
    ),
    shouldDryRunPreamble,
  };
}

function resolveDeferredLifeTriggerPreValidation(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
): boolean {
  if (!pending.lifeTriggerWindow?.deferPreValidation) return true;
  if (
    pending.ability.timing === 'onTrigger' &&
    pending.ability.triggerType === 'raid' &&
    pending.ability.optional &&
    pending.ability.confirmOptionalBeforeActions
  )
    return true;

  const sourceCard = findCardById(G, pending.sourceCardId);
  if (!sourceCard) return false;

  return runPreValidation(G, sourceCard, pending.ability, activePlayerId, pending.ability.timing)
    .valid;
}

function defersPreambleCommit(pending: PendingAbility): boolean {
  return (
    defersExplicitTriggerUse(pending) ||
    optionalRaidAttachmentUse(pending) !== undefined ||
    isCancellableEnergySelection(pending) ||
    isCancellableAttackSwap(pending) ||
    defersOptionalTargetLimit(pending) ||
    isOptionalAttackTargetForLineMove(pending)
  );
}

function resolvePreambleCheck(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
): false | ResolutionResult | true {
  const preambleConfig = getPreambleAbility(pending);
  if (!preambleConfig) {
    return false;
  }

  const selectedCardId = G.activeResolution?.targets;
  const preamblePassed = checkAbilityPreamble(
    G,
    preambleConfig.abilityForPreamble,
    pending.sourceCardId,
    activePlayerId,
    preambleConfig.shouldDryRunPreamble || defersPreambleCommit(pending),
    pending.context,
    selectedCardId,
  );

  if (!preamblePassed) {
    return false;
  }

  if (typeof preamblePassed === 'object' && 'status' in preamblePassed) {
    return preamblePassed;
  }

  return true;
}

/**
 * Phase: CHECKING_PREAMBLE
 * Validates in-game prerequisites (e.g. AP check, energy check, condition check).
 *
 * Transitions to AWAITING_OPTIONAL_CONFIRM on success.
 * Early exits via finishCurrentAndTryNext on failure.
 */
export function handleCheckPreamble(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  _currentCount: number,
): ResolutionResult | void {
  if (!pending.preambleChecked) {
    if (!resolveDeferredLifeTriggerPreValidation(G, pending, activePlayerId)) {
      finishCurrentAndTryNext(G, activePlayerId);
      return;
    }

    const preambleResult = resolvePreambleCheck(G, pending, activePlayerId);
    if (preambleResult === false) {
      finishCurrentAndTryNext(G, activePlayerId);
      return;
    }
    if (preambleResult !== true) {
      return preambleResult;
    }

    const deferredWaiver = pending.activationWaiverId && shouldDeferOptionalCost(pending);
    if (!isCancellableEnergySelection(pending) && !deferredWaiver) {
      recordActivateMainHistoryIfRequired(G, pending, activePlayerId);
    }
    pending.preambleChecked = true;
  }

  G.activeResolution!.phase = 'AWAITING_OPTIONAL_CONFIRM';
}

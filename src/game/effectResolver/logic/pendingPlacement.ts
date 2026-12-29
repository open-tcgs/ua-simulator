import { placementSuspension, placementCause, carryPlacementOwner } from './placementSave';
import type { GameState } from '@core-types';
import type { PlacementOwner } from '../../../types/gameState/resolution/activeResolution';
import type { ResolutionResult } from '../types';
import { findCardContainer } from '../queries';
import { updateMovementTracking } from '../execute';
import {
  appendPendingSavedActionResult,
  consumePendingSavedResultPlay,
  queueNextPendingSavedResultPlay,
  recordSuccessfulSavedMove,
} from '../../actions/saveActionResult';
import {
  createPlacementResolverContext,
  resumeFieldPlacementMoveToZone,
} from '../../actions/moveToZone';
import { getPendingDeRaidAction, resumeFieldPlacementDeRaid } from '../../actions/deraid';
import { suspendedMovement } from '../../movement/continuations';
import { returnStagedWindowCard } from '../../movement/windows';
import { reviseResolutionDecision } from './resolutionDecision';
import {
  matchesPlacementAction,
  setPendingPlacementResult,
  validPlacementSuspension,
} from './placementActionContinuation';
import { isFieldMoveReplacement } from '../queries/isFieldMoveReplacement';
import { triggerAbilities } from './triggerAbility';
import { queuePlayedTriggerGroups } from './playTriggerOrdering';

export {
  bindInterruptedPlacement,
  capturePlacementAction,
  setPendingPlacementResult,
} from './placementActionContinuation';

type PendingPlacement = NonNullable<GameState['pendingPlayCard']>;
type PlacementOutcome = 'placed' | 'cancelled' | 'aborted' | 'retry';

/** Preserve saved-result and batch continuation metadata across field-overflow replacement. */
export function retainPendingPlayOnOverflow(
  G: GameState,
  pending: PendingPlacement,
  result: ResolutionResult,
): void {
  const replacement = G.pendingPlayCard;
  if (
    result.status !== 'WAITING_FOR_INPUT' ||
    result.stage !== 'pickFieldReplacement' ||
    replacement?.cardId !== pending.cardId
  ) {
    return;
  }
  carryPlacementOwner(G, pending);
  replacement.autoPlacement = pending.autoPlacement;
  replacement.validDestinations = pending.validDestinations;
  replacement.remainingCardIds = pending.remainingCardIds;
  replacement.saveResultAs = pending.saveResultAs;
  replacement.savedResultOwner = pending.savedResultOwner;
  replacement.savedResultKey = pending.savedResultKey;
  if (pending.onPlayedBatch !== undefined) {
    replacement.onPlayedBatch = pending.onPlayedBatch;
  }
  if (pending.destinationZoneAfterPlay !== undefined) {
    replacement.destinationZoneAfterPlay = pending.destinationZoneAfterPlay;
  }
  if (pending.originalSourceZone !== undefined) {
    replacement.originalSourceZone = pending.originalSourceZone;
  }
}

/** Guard before costs, field removal, movement, or cancellation mutate the state. */
export function canCompletePendingPlacement(G: GameState, pending: PendingPlacement): boolean {
  if (G.pendingPlayCard !== pending) return false;
  const owner = placementSuspension(G);
  return !owner || validPlacementSuspension(G, owner);
}

/** Report only committed movement; saved selections are consumed by completion once. */
export function recordPendingPlacement(
  G: GameState,
  pending: PendingPlacement,
  zone: 'frontLine' | 'energyLine',
  eventCountBefore: number,
): number {
  if (findCardContainer(G, pending.cardId)?.zone !== zone) return 0;
  if (isFieldMoveReplacement(pending)) {
    return recordPendingMovement(G, pending, zone, eventCountBefore);
  }
  updateMovementTracking(G, eventCountBefore, G.turnHistory.events.length);
  appendPendingSavedActionResult(G, pending, pending.cardId, eventCountBefore);
  return 1;
}

function recordPendingMovement(
  G: GameState,
  pending: PendingPlacement,
  zone: 'frontLine' | 'energyLine',
  eventCountBefore: number,
): number {
  const continuation = suspendedMovement(G);
  const action = continuation && G.activeResolution?.ability?.actions[continuation.actionIndex];
  const saveResultAs =
    action?.type === 'moveToZone' ? action.saveResultAs : getPendingDeRaidAction(G)?.saveResultAs;
  const destination = continuation?.requestedDestination ?? zone;
  return Number(
    recordSuccessfulSavedMove(G, saveResultAs, pending.cardId, destination, eventCountBefore),
  );
}

function completePlacementAction(G: GameState, owner: PlacementOwner, resultCount: number): void {
  // The caller validates ownership before mutation and before resuming a batch.
  G.activeResolution!.suspendedPlacement = undefined;
  G.activeResolution!.actionIndex = owner.actionIndex + 1;
  setPendingPlacementResult(G, resultCount);
}

function resumePlacedMovement(
  G: GameState,
  pending: PendingPlacement,
  placedCount: 0 | 1 = 1,
): ResolutionResult | void {
  const continuation = suspendedMovement(G)!;
  const deRaid = getPendingDeRaidAction(G);
  G.activeResolution!.suspendedPlacement = undefined;
  G.pendingPlayCard = undefined;
  const result = deRaid
    ? resumeFieldPlacementDeRaid(
        G,
        deRaid,
        continuation,
        placedCount,
        createPlacementResolverContext(G, continuation, placementCause(G, pending)),
      )
    : resumeFieldPlacementMoveToZone(G, continuation, placedCount, placementCause(G, pending));
  if (typeof result === 'object') {
    // A later target can open another prompt for the same confirmed action.
    const next = suspendedMovement(G);
    if (next && continuation.chosenTargets) next.chosenTargets = continuation.chosenTargets;
    return result;
  }
  if (!matchesPlacementAction(G, continuation)) {
    return { status: 'INVALID', playerId: continuation.resolverPlayerId };
  }
  completePlacementAction(G, continuation, result);
}

function retryPlacement(G: GameState, pending: PendingPlacement): ResolutionResult {
  pending.targetZone = undefined;
  pending.resolutionDecision = reviseResolutionDecision(pending.resolutionDecision);
  return { status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities', playerId: pending.playerId };
}

/**
 * Finish a pending placement exactly once. Interrupted actions explicitly own
 * their final advance; queued plays have already advanced through the normal
 * executor; moveToZone retains its remaining-target continuation. This helper
 * does not drain the ability queue, so automatic and public paths share it.
 */
export function completePendingPlacement(
  G: GameState,
  pending: PendingPlacement,
  outcome: PlacementOutcome,
  resultCount?: number,
): ResolutionResult | void {
  if (!canCompletePendingPlacement(G, pending)) {
    return { status: 'INVALID', playerId: pending.playerId };
  }
  if (resultCount !== undefined) setPendingPlacementResult(G, resultCount);
  if (outcome === 'retry') return retryPlacement(G, pending);
  if (outcome !== 'placed' || resultCount === 0) returnStagedWindowCard(G, pending);
  if (outcome === 'placed') return completePlacedCard(G, pending, resultCount);
  // A cancelled movement skips this card and attempts the remaining targets.
  if (suspendedMovement(G)) return resumePlacedMovement(G, pending, 0);
  finishPendingPlay(G, pending, resultCount);
}

function completePlacedCard(
  G: GameState,
  pending: PendingPlacement,
  resultCount: number | undefined,
): ResolutionResult | void {
  const canContinueAutomatically =
    !!pending.autoPlacement && !pending.isRaid && !pending.savedResultKey;
  if (resultCount !== 0) consumePendingSavedResultPlay(G, pending);
  if (suspendedMovement(G)) {
    return resumePlacedMovement(G, pending, resultCount === 0 ? 0 : 1);
  }
  if (queueNextPendingSavedResultPlay(G, pending)) {
    if (canContinueAutomatically) return;
    return { status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities', playerId: pending.playerId };
  }
  finishPendingPlay(G, pending, resultCount);
}

function finishPendingPlay(
  G: GameState,
  pending: PendingPlacement,
  resultCount: number | undefined,
): void {
  const owner = placementSuspension(G);
  if (owner) {
    completePlacementAction(G, owner, resultCount ?? 0);
  }
  G.pendingPlayCard = undefined;
  if (!pending.onPlayedBatch?.length) return;
  // Evaluate the entrants' triggers against the board after the entire play group.
  const firstTriggerIndex = G.triggerBuffer.length;
  for (const context of pending.onPlayedBatch) {
    triggerAbilities(G, 'onPlayed', { ...context }, undefined, [], true);
  }
  queuePlayedTriggerGroups(
    G,
    G.triggerBuffer.splice(firstTriggerIndex),
    pending.onPlayedBatch[0].turnPlayerId ?? pending.playerId,
  );
}

import type { GameState } from '../../types/gameState/state';
import type { PendingMoveReplacement } from '../../types/gameState/resolution/pendingMoveReplacement';
import type { PendingFieldPlacementContinuation } from '../../types/gameState/resolution/pendingPlayCard';
import type { ActionZones } from '../../types/primitives/concepts';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { moveCard } from './movement';

type FieldPlacementBatch = Omit<
  PendingFieldPlacementContinuation,
  'actionIndex' | 'abilityId' | 'sourceCardId'
>;

export function storeFieldPlacementBatch(G: GameState, batch: FieldPlacementBatch): void {
  const pending = G.pendingPlayCard;
  const active = G.activeResolution;
  if (!pending?.targetZone || !active) return;
  pending.fieldPlacementContinuation = {
    actionIndex: active.actionIndex ?? 0,
    abilityId: active.ability?.id,
    sourceCardId: active.sourceCardId ?? batch.moveSourceCardId,
    ...batch,
  };
}

// Older replacement offers can omit provenance on either the original move or the active action.
// eslint-disable-next-line complexity
export function storeReplacementFieldPlacementBatch(
  G: GameState,
  replacement: PendingMoveReplacement,
  remainingTargetIds: string[],
  runningCount: number,
  requestedDestination: ActionZones,
): void {
  const pending = G.pendingPlayCard;
  const active = G.activeResolution;
  if (!pending?.targetZone || !active) return;
  const { originalMove, continuation } = replacement;
  const action = continuation?.action;
  pending.fieldPlacementContinuation = {
    actionIndex: originalMove.actionIndex ?? active.actionIndex ?? 0,
    abilityId: active.ability?.id,
    sourceCardId: active.sourceCardId ?? originalMove.sourceCardId ?? '',
    resolverPlayerId: active.playerId ?? continuation?.playerId ?? replacement.replacement.playerId,
    remainingTargetIds,
    runningCount,
    resultCount: continuation?.resultCount,
    targetZone:
      (action?.type === 'moveToZone' ? action.destinationZone : undefined) ?? requestedDestination,
    requestedDestination,
    moveSourceCardId: originalMove.sourceCardId ?? '',
    moveLocation: originalMove.moveLocation,
    faceUpTopCard: originalMove.faceUpTopCard ?? false,
    movementBatchId: originalMove.cause?.movementBatchId ?? '',
    movementCause: originalMove.cause,
    sourceAbilityId: originalMove.cause?.sourceAbilityId,
  };
}

export function canResumeFieldPlacementBatch(
  G: GameState,
  continuation: PendingFieldPlacementContinuation,
): boolean {
  const active = G.activeResolution;
  return (
    !!active &&
    active.actionIndex === continuation.actionIndex &&
    active.sourceCardId === continuation.sourceCardId &&
    active.playerId === continuation.resolverPlayerId &&
    active.ability?.id === continuation.abilityId
  );
}

export function getPlaceUnderContinuationAction(
  continuation: PendingMoveReplacement['continuation'],
) {
  if (continuation?.actionType !== 'placeUnder') return undefined;
  return continuation.action?.type === 'placeUnder' ? continuation.action : undefined;
}

export function getPlaceUnderContinuationVisibility(
  action: ReturnType<typeof getPlaceUnderContinuationAction>,
) {
  if (!action) return undefined;
  return action.visibility === 'hidden' ? 'private' : (action.visibility ?? 'private');
}

function carryInterruptedMovement(
  previous: PendingMoveReplacement,
  next: PendingMoveReplacement | undefined,
): void {
  if (!next) return;
  if (previous.continuation) next.continuation = previous.continuation;
  if (previous.paidReplacementContinuation) {
    next.paidReplacementContinuation = previous.paidReplacementContinuation;
  }
  if (previous.resume) next.resume = previous.resume;
}

export function replayMovementReplacement(
  G: GameState,
  pending: PendingMoveReplacement,
  reason: 'declined' | 'failedPayment',
) {
  if (G.activeResolution) {
    G.activeResolution.pendingMoveReplacement = {
      ...pending,
      ...(reason === 'failedPayment' ? { phase: 'offered' } : {}),
      bypassReplacementSourceIds: [
        ...(pending.bypassReplacementSourceIds ?? []),
        pending.replacement.sourceCardId,
      ],
    };
  }

  const original = pending.originalMove;
  const sourceZone = findCardContainer(G, original.cardId)?.zone;
  const placeUnderAction = getPlaceUnderContinuationAction(pending.continuation);
  const eventStart = G.turnHistory.events.length;
  const result = moveCard(
    G,
    original.cardId,
    original.toZone,
    original.sourceCardId,
    undefined,
    original.cause,
    original.moveLocation,
    original.faceUpTopCard ?? false,
    getPlaceUnderContinuationVisibility(placeUnderAction),
    original.privateGroupDestinationId
      ? { privateGroupDestinationId: original.privateGroupDestinationId }
      : undefined,
  );
  // This wait belongs to the original move replayed above. The live offer owns
  // its decision token, provider and bypass list, while the interrupted work
  // still belongs to the original move.
  if (result?.stage === 'pickMoveReplacement') {
    carryInterruptedMovement(pending, G.activeResolution?.pendingMoveReplacement);
  }
  return { result, sourceZone, placeUnderAction, eventStart };
}

export function clearReplayedMovementReplacement(
  G: GameState,
  pending: PendingMoveReplacement,
): void {
  const active = G.activeResolution;
  const current = active?.pendingMoveReplacement;
  if (!active || !current) return;
  if (
    current === pending ||
    current.replacement.sourceCardId === pending.replacement.sourceCardId
  ) {
    active.pendingMoveReplacement = undefined;
  }
}

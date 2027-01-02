import { GameState, PlaceUnderAction } from '@core-types';
import { moveCard } from '../effectResolver/mutators/moveCard';
import { recordSuccessfulAttachmentMove } from '../effectResolver/logic/pendingAbility/optionalRaidAttachmentUse';
import { setRaidBaseLink } from '../movement/stackTopology';
import {
  getValidPlaceUnderDestinationIds,
  getValidPlaceUnderSourceIds,
  isPlaceUnderDestinationSelectionValid,
  matchesPlaceUnderRestrictions,
  matchesPlaceUnderSourceParent,
} from '../effectResolver/queries/getValidPlaceUnderTargetIds';
import { findCardById, findCardContainer } from '../effectResolver/queries';
import { ResolutionResult, ResolverContext } from '../effectResolver/types';
import { initializeSavedActionResult } from './saveActionResult';

export const placeUnderTargetHandler = (
  G: GameState,
  action: PlaceUnderAction,
  _sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult => {
  const pendingSourceIds = G.activeResolution?.placeUnderTargetSourceIds;
  if (pendingSourceIds?.length) {
    return placeSelectedCardsUnderDestination(G, action, pendingSourceIds, playerId, ctx);
  }

  initializeSavedActionResult(G, action.saveResultAs);

  const sourceIds = resolveSourceIds(G, action, _sourceCardId, playerId);
  if (sourceIds.length === 0) {
    return 0;
  }

  const dynamicMoveResult = moveToDynamicDestinationIfPresent(
    G,
    action,
    sourceIds,
    _sourceCardId,
    playerId,
    ctx,
  );
  if (dynamicMoveResult !== null) {
    return dynamicMoveResult;
  }

  return requestDestinationSelection(G, action, sourceIds, _sourceCardId, playerId);
};

function resolveSourceIds(
  G: GameState,
  action: PlaceUnderAction,
  sourceCardId: string,
  playerId: string,
): string[] {
  if (action.sourceTarget) {
    const sourceCard = findCardById(G, sourceCardId);
    if (
      !sourceCard ||
      !matchesPlaceUnderRestrictions(sourceCard, action.sourceRestrictions, {
        G,
        sourceCardId,
        playerId,
      })
    ) {
      return [];
    }
    return [sourceCardId];
  }

  const chosenTargets = action.chosenTargets ?? [];
  if (
    !action.sourceRestrictions.savedResultKey &&
    !action.sourceRestrictions.zones?.includes('under')
  ) {
    return chosenTargets;
  }
  const validTargets = new Set(getValidPlaceUnderSourceIds(G, action, playerId, sourceCardId));
  return new Set(chosenTargets).size === chosenTargets.length &&
    chosenTargets.every((id) => validTargets.has(id))
    ? chosenTargets
    : [];
}

function moveToDynamicDestinationIfPresent(
  G: GameState,
  action: PlaceUnderAction,
  sourceIds: string[],
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): number | ResolutionResult | null {
  if (!action.destinationTarget) return null;
  const [dynamicDestinationId] = getValidPlaceUnderDestinationIds(
    G,
    action,
    playerId,
    sourceCardId,
  );
  if (!dynamicDestinationId) return 0;

  return moveSelectedCardsUnderDestination(
    G,
    action,
    sourceIds,
    dynamicDestinationId,
    playerId,
    ctx,
  );
}

function requestDestinationSelection(
  G: GameState,
  action: PlaceUnderAction,
  sourceIds: string[],
  sourceCardId: string,
  playerId: string,
): number | ResolutionResult {
  const destinationIds = getValidPlaceUnderDestinationIds(G, action, playerId, sourceCardId);
  if (destinationIds.length === 0) {
    return 0;
  }

  if (G.activeResolution) {
    G.activeResolution.placeUnderTargetSourceIds = [...sourceIds];
    G.activeResolution.validTargets = destinationIds;
    G.activeResolution.targets = [];
    G.activeResolution.selectedTargets = undefined;
  }

  return { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget', playerId };
}

function placeSelectedCardsUnderDestination(
  G: GameState,
  action: PlaceUnderAction,
  sourceIds: string[],
  playerId: string,
  ctx?: ResolverContext,
): number | ResolutionResult {
  const targets = action.chosenTargets ?? [];
  if (!isPlaceUnderDestinationSelectionValid(action, targets)) {
    return { status: 'INVALID', playerId };
  }
  const destinationId = targets[0];
  if (!destinationId) {
    clearPendingPlaceUnderSourceIds(G);
    return 0;
  }

  const parentContext = { G, sourceCardId: G.activeResolution?.sourceCardId, playerId };
  if (
    sourceIds.some(
      (id) => !matchesPlaceUnderSourceParent(id, action.parentRestrictions, parentContext),
    )
  ) {
    return { status: 'INVALID', playerId };
  }
  return moveSelectedCardsUnderDestination(G, action, sourceIds, destinationId, playerId, ctx);
}

function recordLastMovedResolutionMetadata(
  G: GameState,
  sourceId: string,
  sourceZone?: string,
  sourceVisibility?: string,
): void {
  if (G.activeResolution) {
    G.activeResolution.lastMovedCardId = sourceId;
    G.activeResolution.lastMovedCardSourceZone = sourceZone as never;
    G.activeResolution.lastMovedCardSourceVisibility = sourceVisibility as never;
  }
}

function moveSelectedCardsUnderDestination(
  G: GameState,
  action: PlaceUnderAction,
  sourceIds: string[],
  destinationId: string,
  playerId: string,
  ctx?: ResolverContext,
): number | ResolutionResult {
  clearPendingPlaceUnderSourceIds(G);

  let movedCount = 0;
  let firstArrival: string | undefined;
  for (let i = 0; i < sourceIds.length; i++) {
    const sourceId = sourceIds[i]!;
    if (findCardContainer(G, sourceId)?.parentCardId === destinationId) continue;
    const eventStart = G.turnHistory.events.length;
    const result = moveOneCardUnderDestination(G, action, sourceId, destinationId, ctx);

    if (typeof result === 'object' && 'status' in result) {
      storePlaceUnderContinuation(G, action, sourceIds, i + 1, movedCount, playerId);
      return result;
    }
    if (recordSuccessfulAttachmentMove(G, action, sourceId, eventStart)) {
      firstArrival ??= sourceId;
      movedCount++;
    }
  }

  if (action.markDestinationRaided && firstArrival) {
    markDestinationAsRaided(G, destinationId, firstArrival);
  }

  return movedCount;
}

function storePlaceUnderContinuation(
  G: GameState,
  action: PlaceUnderAction,
  sourceIds: string[],
  nextIndex: number,
  movedCount: number,
  playerId: string,
): void {
  if (!G.activeResolution?.pendingMoveReplacement) return;
  G.activeResolution.pendingMoveReplacement.continuation = {
    actionType: 'placeUnder',
    remainingTargetIds: sourceIds.slice(nextIndex),
    runningCount: movedCount,
    playerId,
    action,
  };
}

function moveOneCardUnderDestination(
  G: GameState,
  action: PlaceUnderAction,
  sourceId: string,
  destinationId: string,
  ctx?: ResolverContext,
): number | ResolutionResult {
  const sourceContainer = findCardContainer(G, sourceId);
  const sourceCard = findCardById(G, sourceId);
  const result = moveCard(
    G,
    sourceId,
    'under',
    destinationId,
    ctx,
    getPlaceUnderMovementCause(G, destinationId, ctx),
    undefined,
    false,
    action.visibility === 'hidden' ? 'private' : (action.visibility ?? 'private'),
    action.transferMode === 'privateGroup'
      ? { privateGroupDestinationId: destinationId }
      : undefined,
  );
  if (typeof result === 'object' && 'status' in result) return result;
  recordLastMovedResolutionMetadata(G, sourceId, sourceContainer?.zone, sourceCard?.visibility);
  return 1;
}

function getPlaceUnderMovementCause(G: GameState, destinationId: string, ctx?: ResolverContext) {
  const trigger = ctx?.triggerContext;
  return {
    category: 'ability' as const,
    sourceCardId: G.activeResolution?.sourceCardId ?? destinationId,
    movementBatchId: trigger?.movementBatchId,
    battleResult: trigger?.battleResult,
    attackerCardId: trigger?.attackerCardId,
    blockerCardId: trigger?.blockerCardId,
  };
}

function markDestinationAsRaided(
  G: GameState,
  destinationId: string,
  raidedCardId: string | undefined,
): void {
  const destinationCard = findCardById(G, destinationId);
  if (!destinationCard || !raidedCardId) return;

  setRaidBaseLink(destinationCard, raidedCardId);
}

function clearPendingPlaceUnderSourceIds(G: GameState): void {
  if (G.activeResolution) {
    G.activeResolution.placeUnderTargetSourceIds = undefined;
    G.activeResolution.placeUnderTargetDestinationId = undefined;
  }
}

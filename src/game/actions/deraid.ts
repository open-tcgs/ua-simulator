import type { DeRaidAction, GameState } from '@core-types';
import { resolveTargetIds } from '../effectResolver/queries/resolveTargetIds';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { findCardById } from '../effectResolver/queries/findCardById';
import type { PendingFieldPlacementContinuation } from '../../types/gameState/resolution/pendingPlayCard';
import type { ResolutionResult, ResolverContext } from '../effectResolver/types';
import { deRaidStack } from '../movement/stacks';
import { storeFieldPlacementBatch } from '../movement/continuations';
import { appendSavedActionResult, initializeSavedActionResult } from './saveActionResult';

/**
 * Handle the deRaid action: moves the top card of a raided unit to another zone while leaving the base card in its place.
 */
export const deRaidHandler = (
  G: GameState,
  action: DeRaidAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult => {
  initializeSavedActionResult(G, action.saveResultAs);
  const targetIds = resolveTargetIds(G, action, sourceCardId, playerId);
  return deRaidTargets(G, action, sourceCardId, playerId, targetIds, 0, ctx);
};

function deRaidTargets(
  G: GameState,
  action: DeRaidAction,
  sourceCardId: string,
  playerId: string,
  targetIds: string[],
  runningCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult {
  const destinationZone = action.destinationZone || 'sidelined';
  let deRaidedCount = runningCount;
  for (const [index, targetId] of targetIds.entries()) {
    const result = deRaidStack(G, targetId, sourceCardId, destinationZone, action, ctx);
    if (result.kind === 'pending') {
      storeFieldPlacementBatch(G, {
        resolverPlayerId: playerId,
        remainingTargetIds: targetIds.slice(index + 1),
        runningCount: deRaidedCount,
        targetZone: destinationZone,
        requestedDestination: G.pendingPlayCard?.targetZone ?? destinationZone,
        moveSourceCardId: sourceCardId,
        faceUpTopCard: false,
        movementBatchId: '',
      });
      return result.resolution;
    }
    if (result.kind === 'settled') {
      if (result.baseCardId !== undefined)
        appendSavedActionResult(G, action.saveResultAs, result.baseCardId);
      deRaidedCount++;
    }
  }

  return deRaidedCount;
}

export function getPendingDeRaidAction(
  G: GameState,
  pending: NonNullable<GameState['pendingPlayCard']>,
) {
  const continuation = pending.fieldPlacementContinuation;
  if (!continuation) return undefined;
  const action = G.activeResolution?.ability?.actions[continuation.actionIndex];
  return action?.type === 'deRaid' && action.detachBase ? action : undefined;
}

export function hasLivePendingRaidBase(
  G: GameState,
  pending: NonNullable<GameState['pendingPlayCard']>,
  action: DeRaidAction,
): boolean {
  const continuation = pending.fieldPlacementContinuation!;
  const location = findCardContainer(G, pending.cardId);
  if (location?.playerId !== pending.playerId || !location.parentCardId) return false;
  const host = findCardById(G, location.parentCardId);
  return (
    host?.isRaided === true &&
    host.raidedCard === pending.cardId &&
    resolveTargetIds(G, action, continuation.sourceCardId, continuation.resolverPlayerId).includes(
      location.parentCardId,
    )
  );
}

export function resumeFieldPlacementDeRaid(
  G: GameState,
  action: DeRaidAction,
  continuation: PendingFieldPlacementContinuation,
  placedCount: 0 | 1,
  ctx: ResolverContext,
): number | ResolutionResult {
  return deRaidTargets(
    G,
    action,
    continuation.sourceCardId,
    continuation.resolverPlayerId,
    continuation.remainingTargetIds,
    continuation.runningCount + placedCount,
    ctx,
  );
}

import { GameState, MoveGroupedCardsAction } from '@core-types';
import { nanoid } from 'nanoid';
import { moveCard } from '../effectResolver/mutators/moveCard';
import { executeMovement } from '../movement/movement';
import {
  canEnterFieldZone,
  findCardContainer,
  isMoveGroupedCardsSelectionValid,
} from '../effectResolver/queries';
import { resolveOtherLineDestination } from '../effectResolver/queries/resolveOtherLineDestination';
import { ResolutionResult, ResolverContext } from '../effectResolver/types';
import { buildAbilityMoveCause } from './zoneChangeCause';

export const moveGroupedCardsHandler = (
  G: GameState,
  action: MoveGroupedCardsAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult => {
  const targetIds = action.chosenTargets ?? [];
  if (!isMoveGroupedCardsSelectionValid(G, action, sourceCardId, playerId, targetIds)) {
    return { status: 'INVALID', playerId };
  }

  const movementBatchId = nanoid(8);
  let movedCount = 0;

  for (const targetId of targetIds) {
    const result = moveGroupedCard(
      G,
      targetId,
      sourceCardId,
      ctx,
      action.destinationZone,
      movementBatchId,
    );
    if (typeof result === 'object' && 'status' in result) return result;
    movedCount += result;
  }

  return movedCount;
};

function moveGroupedCard(
  G: GameState,
  targetId: string,
  sourceCardId: string,
  ctx: ResolverContext | undefined,
  destinationZone: MoveGroupedCardsAction['destinationZone'],
  movementBatchId: string,
): number | ResolutionResult {
  const source = findCardContainer(G, targetId);
  const card = source?.container.find((candidate) => candidate.gameCardId === targetId);
  if (!source || !card) return 0;

  const effectiveDestination = resolveOtherLineDestination(destinationZone, source.zone);
  if (!canEnterFieldZone(G, card, source.playerId, effectiveDestination)) return 0;

  const cause = buildAbilityMoveCause(destinationZone, sourceCardId, movementBatchId, ctx);
  if (destinationZone === 'under' || destinationZone === 'none') {
    // Keep the legacy outcomes for attachment and the authored none destination.
    return moveCard(G, targetId, destinationZone, sourceCardId, ctx, cause) ?? 1;
  }
  const result = executeMovement(G, {
    cardId: targetId,
    destination: { zone: destinationZone },
    sourceCardId,
    context: ctx,
    cause,
  });
  return result.kind === 'pending' ? result.resolution : 1;
}

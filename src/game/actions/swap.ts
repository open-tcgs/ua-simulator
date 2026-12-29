import type { GameState } from '../../types/gameState';
import { SwapAction } from '../../types/actions/families';
import { logger } from '@engine/utils';
import { nanoid } from 'nanoid';
import { executeSwap } from '../movement/movement';
import type { ResolutionResult, ResolverContext } from '../effectResolver/types';
import { resolveTargetIds } from '../effectResolver/queries/resolveTargetIds';
import { getLegalSwapPair } from '../effectResolver/queries/swap';
import { matchesSelectionRelation } from '../effectResolver/queries/selectionRelation';
import { buildAbilityMoveCause } from './zoneChangeCause';

function getTargetIds(
  G: GameState,
  action: SwapAction,
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): string[] {
  if (action.target === 'lastChosen')
    return resolveTargetIds(G, action, sourceCardId, playerId, ctx?.triggerContext);
  const ids = [...(action.chosenTargets ?? [])];
  if (ids.length === 1 && sourceCardId) ids.push(sourceCardId);
  return ids;
}

export const swapHandler = (
  G: GameState,
  action: SwapAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult => {
  const targetIds = getTargetIds(G, action, sourceCardId, playerId, ctx);
  if (targetIds.length !== 2) {
    logger.debug(`executeActions: swap requires exactly 2 targets, got ${targetIds.length}`);
    return 0;
  }

  const [firstId, secondId] = targetIds;
  if (!getLegalSwapPair(G, firstId, secondId, playerId, sourceCardId)) {
    logger.debug('executeActions: swap requires two legal destinations');
    return 0;
  }
  if (
    action.selectionRelation &&
    !matchesSelectionRelation(
      G,
      action.selectionRelation,
      [firstId, secondId],
      ctx?.triggerContext?.turnPlayerId,
    )
  ) {
    logger.debug('executeActions: swap targets do not satisfy the selection relation');
    return 0;
  }

  const cause = {
    ...buildAbilityMoveCause('otherLine', sourceCardId, nanoid(8), ctx),
    sourcePlayerId: playerId,
  };
  const result = executeSwap(G, {
    cardIds: [firstId, secondId],
    cause,
    context: ctx,
    bufferTriggers: true,
  });
  return result.kind === 'swapped' ? (result.resolution ?? 2) : 0;
};

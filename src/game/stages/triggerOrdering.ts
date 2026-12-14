import { INVALID_MOVE } from 'boardgame.io/core';
import { GameState } from '../../types';
import { StageConfig } from 'boardgame.io';
import { handleResolutionResult, type StageMoveContext } from './ability.utils';
import { sharedMoves } from './sharedMoves';
import { resolveCombatTriggers } from '../effectResolver';
import { orchestration } from '../moves/triggerOrdering';
import { getResolverPlayerId } from './resolverOwner';

export const orderTriggersStage: StageConfig<GameState> = {
  moves: {
    ...sharedMoves,
    chooseTriggerOrder: (
      context: StageMoveContext,
      args: { order: number[] } | { batchId: string; groupId: string },
    ) => {
      const { G, ctx } = context;
      const playerId = G.triggerBufferPlayerId ?? getResolverPlayerId(G, ctx);
      const result = orchestration.chooseTriggerOrder(G, playerId, args);
      if (result === INVALID_MOVE) return INVALID_MOVE;

      const res = resolveCombatTriggers(G, playerId);
      handleResolutionResult({ ...context, result: res });
    },
  },
};

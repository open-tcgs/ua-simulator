import { GameState, Events, INVALID_MOVE } from '../../types';
import { StageConfig, Ctx } from 'boardgame.io';
import { continuePostResolutionAction } from './ability.utils';

export const performEndTurn = (G: GameState, ctx: Ctx, events: Events, playerID: string) => {
  const activePlayerID = playerID || ctx.currentPlayer;

  if (!G.postResolutionAction) {
    G.postResolutionAction = {
      type: 'endTurn',
      playerId: activePlayerID,
      status: 'pending',
    };
  }

  continuePostResolutionAction(G, events, ctx);
};

const finishEndStage = (
  { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
  playerID?: string,
) => {
  if (playerID && playerID !== ctx.currentPlayer) return INVALID_MOVE;
  return performEndTurn(G, ctx, events, ctx.currentPlayer);
};

export const endStage: StageConfig<GameState> = {
  moves: {
    forceEndTurn: finishEndStage,
    endTurn: finishEndStage,
  },
};

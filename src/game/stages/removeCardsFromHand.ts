import { StageConfig, Ctx } from 'boardgame.io';
import { GameState, Events } from '../../types';
import { sharedMoves } from './sharedMoves';
import { orchestration } from '../moves/removeCardsFromHand';

export const removeCardsFromHandStage: StageConfig<GameState> = {
  moves: {
    ...sharedMoves,
    removeCardFromHand: (
      { G, events }: { G: GameState; ctx: Ctx; events: Events },
      playerID: string,
      cardId: string,
      discardOrRemove: 'discard' | 'remove' = 'remove',
    ) => {
      const destination = discardOrRemove === 'discard' ? 'sidelined' : 'removal';
      const result = orchestration.removeCardFromHand(G, playerID, cardId, destination);

      if (result.okToMoveOn) {
        if (G.nextStage) {
          events.setStage(G.nextStage);
        } else {
          events.endTurn();
        }
      }
    },
  },
};

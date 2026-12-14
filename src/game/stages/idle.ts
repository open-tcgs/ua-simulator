import { StageConfig } from 'boardgame.io';
import { GameState } from '../../types';
import { sharedMoves } from './sharedMoves';

export const idleStage: StageConfig<GameState> = {
  moves: {
    ...sharedMoves,
  },
};

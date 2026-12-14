import type { Game } from 'boardgame.io';
import type { GameState } from '../types/gameState/state';
import { debugMoves } from './stages/debugMoves';
import { mapGameMoves } from './mapGameMoves';

const localMoveNames = new Set([
  ...Object.keys(debugMoves),
  'resetGame',
  'debugKillPlayer',
  'placeDebugUnit',
]);

export function withoutLocalMoves(game: Game<GameState>): Game<GameState> {
  return mapGameMoves(game, (moves) =>
    Object.fromEntries(Object.entries(moves).filter(([name]) => !localMoveNames.has(name))),
  );
}

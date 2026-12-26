import type { Game, MoveFn } from 'boardgame.io';
import type { GameState } from '../../types/gameState/state';
import { mapGameMoves } from '../mapGameMoves';
import { withCardRegistryTransition } from './cardRegistryTransition';

export function registryGameMethod<
  Context extends { G: GameState },
  Args extends unknown[],
  Result,
>(method: (context: Context, ...args: Args) => Result) {
  return (context: Context, ...args: Args): Result =>
    withCardRegistryTransition(context.G, () => method(context, ...args));
}

export function withRegistryMoves(game: Game<GameState>): Game<GameState> {
  return mapGameMoves(game, (moves) =>
    Object.fromEntries(
      Object.entries(moves).map(([name, move]) => [
        name,
        typeof move === 'function'
          ? registryGameMethod(move as MoveFn<GameState>)
          : { ...move, move: registryGameMethod(move.move) },
      ]),
    ),
  );
}

import type { Plugin } from 'boardgame.io';
import { isDraft, original } from 'immer';
import type { GameState } from '../types/gameState/state';

// Engine actions receive only G, while boardgame.io binds its seeded stream to
// the current synchronous invocation. Never serialize an RNG or a seed into G.
const streams = new WeakMap<GameState, () => number>();
export const OpponentRandomPlugin: Plugin<unknown, unknown, GameState> = {
  name: 'opponent-random',
  fnWrap:
    (move) =>
    (context, ...args) => {
      const { G, random } = context;
      if (!G || !random) return move(context, ...args);
      const previous = streams.get(G);
      streams.set(G, () => random.Number());
      try {
        return move(context, ...args);
      } finally {
        if (previous) streams.set(G, previous);
        else streams.delete(G);
      }
    },
};

export function getOpponentRandomStream(G: GameState) {
  return streams.get(isDraft(G) ? (original(G) ?? G) : G);
}

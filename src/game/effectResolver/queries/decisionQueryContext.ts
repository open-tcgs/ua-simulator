import type { GameState } from '../../../types/gameState/state';
import type { CardInstanceId } from '../../../types/card/publicTypes';
import type { FindCardContainerResults } from './findCardContainer';

type QueryContext = { state: GameState; locations: Map<CardInstanceId, FindCardContainerResults> };
let current: QueryContext | undefined;

/**
 * Share locations during one synchronous read-only traversal of an admitted
 * immutable state. The caller must not mutate descendants during the scope.
 * Mutable probes and reducer drafts bypass this context. Never retain it across
 * a move, an await, or a different observation/knowledge state.
 */
export function withDecisionQueryContext<T>(state: GameState, read: () => T): T {
  const previous = current;
  current = Object.isFrozen(state) ? { state, locations: new Map() } : undefined;
  try {
    return read();
  } finally {
    current = previous;
  }
}

export function decisionCardContainer(
  state: GameState,
  cardId: CardInstanceId,
  locate: (state: GameState, cardId: CardInstanceId) => FindCardContainerResults,
): FindCardContainerResults {
  const context = current;
  if (!context || context.state !== state) return locate(state, cardId);
  let result = context.locations.get(cardId);
  if (result === undefined) {
    result = locate(state, cardId);
    context.locations.set(cardId, result);
  }
  // Callers historically receive fresh wrappers around the original container.
  return result ? { ...result } : null;
}

import type { GameState, PendingAbility } from '@core-types';
import { conditionsMet } from '../../queries/conditions';

/** Advance the current entry to its eligible fallback without committing it. */
export function advanceOptionalFallback(G: GameState, pending: PendingAbility): boolean {
  const fallback = pending.ability.optionalFallback;
  if (
    !fallback ||
    !conditionsMet(G, fallback, pending.sourceCardId, pending.playerId, pending.context)
  ) {
    return false;
  }
  pending.ability = {
    ...pending.ability,
    ...fallback,
    optionalFallback: undefined,
    confirmOptionalBeforeActions: true,
  };
  G.activeResolution = undefined;
  return true;
}

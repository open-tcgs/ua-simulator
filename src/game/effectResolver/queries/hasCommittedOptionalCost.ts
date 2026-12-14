import type { GameState } from '@core-types';

/** Selecting a paid branch commits its cost and ensuing actions to completion. */
export function hasCommittedOptionalCost(G: GameState): boolean {
  const active = G.activeResolution;
  return !!(
    active?.ability?.optional &&
    active.selectedChoiceId !== undefined &&
    active.ability.cost
  );
}

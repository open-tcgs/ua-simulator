import type { GameState } from '@core-types';

export function isAbilityApReadyBlocked(G: GameState, playerId: string): boolean {
  return G.fieldEffects.some(
    (effect) => effect.type === 'abilityApReadyRestriction' && effect.playerId === playerId,
  );
}

import type { CardAbility, GameState } from '@core-types';
import type { ResolvedAbilityGrant } from '../../../types/gameState/fieldEffects/resolvedAbilityGrant';
import { clearResolvedCardEffects } from './resolvedCardEffects';

export function recordResolvedAbilityGrant(
  G: GameState,
  grantedAbility: CardAbility,
  provenance: Omit<ResolvedAbilityGrant, 'type' | 'duration' | 'ability'>,
): void {
  const { duration, ...ability } = grantedAbility;
  G.fieldEffects.push({ type: 'resolvedAbilityGrant', ...provenance, duration, ability });
}

export function clearResolvedAbilityGrants(
  G: GameState,
  cardId: string,
  expires: (duration: CardAbility['duration']) => boolean = () => true,
): void {
  clearResolvedCardEffects(
    G,
    (effect) =>
      effect.type === 'resolvedAbilityGrant' &&
      effect.targetCardId === cardId &&
      expires(effect.duration),
  );
}

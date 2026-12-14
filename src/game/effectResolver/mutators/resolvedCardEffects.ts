import type { FieldEffect, GameState } from '@core-types';
import { clearResolvedFieldEffects } from '../resolvedFieldEffects';

type ResolvedCardEffect =
  | Extract<FieldEffect, { type: 'resolvedAbilityGrant' | 'resolvedKeywordGrant' }>
  | Extract<FieldEffect, { type: 'abilitySuppression'; targetMode: 'card' }>;

function isResolvedCardEffect(effect: FieldEffect): effect is ResolvedCardEffect {
  return (
    effect.type === 'resolvedAbilityGrant' ||
    effect.type === 'resolvedKeywordGrant' ||
    (effect.type === 'abilitySuppression' && effect.targetMode === 'card')
  );
}

export function clearResolvedCardEffects(
  G: GameState,
  expires: (effect: ResolvedCardEffect) => boolean,
): void {
  clearResolvedFieldEffects(G, (effect) => isResolvedCardEffect(effect) && expires(effect));
}

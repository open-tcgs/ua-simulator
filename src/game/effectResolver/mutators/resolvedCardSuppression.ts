import type { FieldEffect, GameState } from '@core-types';
import { clearResolvedCardEffects } from './resolvedCardEffects';

export type ResolvedCardSuppression = Extract<
  FieldEffect,
  { type: 'abilitySuppression'; targetMode: 'card' }
>;

export function isResolvedCardSuppression(effect: FieldEffect): effect is ResolvedCardSuppression {
  return effect.type === 'abilitySuppression' && effect.targetMode === 'card';
}

export function clearResolvedCardSuppression(
  G: GameState,
  expires: (effect: ResolvedCardSuppression) => boolean,
): void {
  clearResolvedCardEffects(G, (effect) => isResolvedCardSuppression(effect) && expires(effect));
}

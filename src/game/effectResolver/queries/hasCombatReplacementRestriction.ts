import type { CardInstance, GameState } from '@core-types';
import { liveEffectProviders } from './liveEffectProviders';
import { matchesRestrictions } from './matchesRestrictions';

export function hasCombatReplacementRestriction(
  G: GameState,
  card: CardInstance,
  playerId: string,
  effectType: 'cannotAttack' | 'cannotBlock',
  route: 'crossCard' | 'liveField',
): boolean {
  const providers = liveEffectProviders(
    G,
    card,
    { playerId },
    {
      route,
      continuousOrPassive: true,
      selectAction: (action) =>
        action.type === 'replacementEffect' && action.effectType === effectType,
    },
  );
  for (const { sourceCardId, action } of providers) {
    if (action.type !== 'replacementEffect') continue;
    if (
      matchesRestrictions(card, action.restrictions, {
        G,
        playerId,
        sourceCardId,
        skipProtectionCheck: true,
      })
    ) {
      return true;
    }
  }
  return false;
}

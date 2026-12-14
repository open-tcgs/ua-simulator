import type { CardRestrictions, GameState } from '@core-types';
import { fieldEffectSources, liveEffectAbilities } from './liveEffectProviders';

// Count rules cannot supply a card satisfying extra identity/stat restrictions.
// Selection metadata does not narrow the identity of the Events being counted.
const queryMetadata = new Set(['type', 'zones', 'targetField', 'minSelection', 'maxSelection']);
const evaluating = new WeakSet<GameState>();

export function isResolvingVirtualZoneCount(G: GameState): boolean {
  return evaluating.has(G);
}

/** Read-time bonuses to ordinary Event counts; never supplies selectable cards. */
export function getVirtualZoneCountBonus(
  G: GameState,
  playerId: string,
  zone: string,
  restrictions: CardRestrictions | undefined,
): number {
  if (zone !== 'sidelined' || restrictions?.type !== 'event') return 0;
  if (Object.keys(restrictions).some((key) => !queryMetadata.has(key))) return 0;
  if (evaluating.has(G)) return 0;
  evaluating.add(G);
  try {
    return sumZoneBonuses(G, playerId, zone);
  } finally {
    evaluating.delete(G);
  }
}

function sumZoneBonuses(G: GameState, playerId: string, zone: string): number {
  const bonuses = new Map<string, number>();
  for (const card of fieldEffectSources(G, playerId, ['frontLine', 'energyLine'])) {
    const abilities = liveEffectAbilities(
      G,
      card,
      { playerId },
      {
        route: 'self',
        conditionBasis: 'state',
        selectAbility: (ability) =>
          ability.timing === 'continuous' && ability.virtualZoneCountBonus?.targetZone === zone,
      },
    );
    for (const { virtualZoneCountBonus: bonus } of abilities) {
      if (!bonus) continue;
      bonuses.set(bonus.stackingKey, Math.max(bonuses.get(bonus.stackingKey) ?? 0, bonus.amount));
    }
  }
  return [...bonuses.values()].reduce((total, amount) => total + amount, 0);
}

import type { CardInstance, CardRestrictions, GameState } from '@core-types';
import { fieldEffectSources, liveEffectAbilities } from './liveEffectProviders';
import { matchesRestrictions } from './matchesRestrictions';

/**
 * Returns extra count supplied by continuous abilities on matching cards.
 * Contributions are intentionally read-time only: they never alter zone sizes
 * or card identity, and a card must already be in the query's candidate set.
 */
export function getCountContribution(
  G: GameState,
  playerId: string,
  sourceCardId: string | undefined,
  candidateCards: CardInstance[],
  queryRestrictions: CardRestrictions | undefined,
  options: { distinct?: boolean } = {},
): number {
  if (options.distinct || !queryRestrictions?.affinity) return 0;

  const activeFieldCardIds = new Set(
    Array.from(
      fieldEffectSources(G, playerId, ['frontLine', 'energyLine']),
      (card) => card.gameCardId,
    ),
  );

  let total = 0;
  for (const card of candidateCards) {
    if (!activeFieldCardIds.has(card.gameCardId)) continue;

    const abilities = liveEffectAbilities(
      G,
      card,
      { playerId },
      {
        route: 'cardOnly',
        // This declaration has its own restrictions for how its count is applied.
        conditionBasis: 'declaration',
        selectAbility: (ability) =>
          ability.timing === 'continuous' &&
          ability.countContribution?.restrictions.affinity === queryRestrictions.affinity,
      },
    );
    for (const { countContribution } of abilities) {
      if (
        countContribution &&
        matchesRestrictions(card, countContribution.restrictions, {
          G,
          playerId,
          sourceCardId,
          skipProtectionCheck: true,
        })
      ) {
        total += countContribution.amount;
      }
    }
  }
  return total;
}

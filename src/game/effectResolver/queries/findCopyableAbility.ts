import type { CardAbility, CardInstance, GainAbilityAction, GameState } from '@core-types';
import { getAllAbilities } from '../../selectors/cardRuntime';

export function bindDonorRaidConditions(
  ability: CardAbility,
  donor: CardInstance,
): CardAbility | undefined {
  const isRaided = Boolean(donor.isRaided || donor.raidedCard);
  const conditions = [];
  for (const condition of ability.conditions ?? []) {
    if (condition.type === 'isRaided' && !condition.checkProperty) {
      if ((condition.value ?? true) !== isRaided) return undefined;
    } else {
      conditions.push(condition);
    }
  }
  // Direct Raid conditions belong to the donor.
  return { ...ability, conditions: ability.conditions && conditions };
}

export function findCopyableAbility(
  G: GameState,
  card: CardInstance,
  filter: NonNullable<GainAbilityAction['deriveFromSource']>,
): CardAbility | undefined {
  for (const ability of getAllAbilities(card, G)) {
    if (filter.abilityTiming && ability.timing !== filter.abilityTiming) continue;
    if (filter.costIncludes?.ap !== undefined && ability.cost?.ap !== filter.costIncludes.ap)
      continue;
    const copy = bindDonorRaidConditions(ability, card);
    if (copy) return copy;
  }
  return undefined;
}

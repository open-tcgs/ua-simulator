import { nanoid } from 'nanoid';
import type { CardDefinition, CardInstance } from './publicTypes';

/** Instantiate validated registry input. Only runtime fields are owned by a copy. */
export function createNativeInstance(
  definition: CardDefinition,
  gameCardId = nanoid(),
): CardInstance {
  const {
    cardNumber,
    restForDuration,
    tempKeywords,
    tempBP = 0,
    tempBPEffects,
    tempEnergyGeneration = 0,
    tempAbilities,
    suppressionEffects,
    isRaided,
    raidedCard,
    abilitiesSuppressed,
    suppressedTimings,
    cardsUnder = [],
  } = definition;
  return {
    gameCardId,
    cardNumber,
    visibility: 'public',
    restForDuration,
    tempBP,
    tempEnergyGeneration,
    tempKeywords: tempKeywords ? structuredClone(tempKeywords) : {},
    tempBPEffects: tempBPEffects ? structuredClone(tempBPEffects) : [],
    tempAbilities: tempAbilities ? structuredClone(tempAbilities) : [],
    suppressionEffects: suppressionEffects ? structuredClone(suppressionEffects) : [],
    ...(isRaided !== undefined && { isRaided }),
    ...(raidedCard !== undefined && { raidedCard }),
    ...(abilitiesSuppressed !== undefined && { abilitiesSuppressed }),
    ...(suppressedTimings && { suppressedTimings: [...suppressedTimings] }),
    // Only authored stacks need new IDs. Movement preserves IDs on existing instances.
    cardsUnder: cardsUnder.map((child, index) =>
      createNativeInstance(child, `${gameCardId}/under/${index}`),
    ),
  };
}

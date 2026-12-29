import { getAbilityInstanceId } from './abilityIdentity';
import type { Card, CardDefinition, CardInstance } from './publicTypes';
import { CardInstanceRuntimeFieldsSchema, LegacyCardInstanceSchema } from './schemas';

type Lookup = (number: string) => Readonly<CardDefinition> | undefined;

/** Extract the existing copy, never instantiate a replacement. Caller must check a
 * lossless round trip against the current registry before committing a migration. */
export function extractLegacyInstance(input: unknown): CardInstance {
  const legacy = LegacyCardInstanceSchema.parse(input);
  function extract(card: typeof legacy): CardInstance {
    return {
      ...CardInstanceRuntimeFieldsSchema.parse(card),
      ...(card.cardsUnder && { cardsUnder: card.cardsUnder.map(extract) }),
    };
  }
  return extract(legacy);
}

/** Registry defaults must never restore cleared runtime values on a snapshot. */
export function printedSnapshotFields(
  definition: Readonly<CardDefinition>,
): Omit<CardDefinition, keyof CardInstance> {
  const printed = { ...definition };
  for (const key of Object.keys(CardInstanceRuntimeFieldsSchema.shape))
    Reflect.deleteProperty(printed, key);
  delete printed.cardsUnder;
  return printed;
}

/** Temporary wire representation. Supply a mask for hidden cards in a player view.
 * Authoritative comparisons alone may resolve hidden cards. */
export function projectLegacyCard(
  card: CardInstance,
  lookup: Lookup,
  mask: (card: CardInstance, index: number) => Card | undefined,
  index = 0,
): Card {
  const back = mask(card, index);
  if (back) return back;
  const definition = lookup(card.cardNumber);
  if (!definition || definition.cardNumber !== card.cardNumber)
    throw new Error('Missing or mismatched definition for ' + card.cardNumber);
  const { projectedPermanentEnergy = 0, ...runtime } = card;
  const printed = printedSnapshotFields(definition);
  if (projectedPermanentEnergy) printed.energyGeneration += projectedPermanentEnergy;
  // Runtime fields absent from this snapshot must not inherit authored defaults.
  return {
    ...printed,
    ...runtime,
    abilities: definition.abilities.map((ability, i) => ({
      ...ability,
      id: getAbilityInstanceId(card.gameCardId, ability.id, i),
    })),
    cardsUnder: card.cardsUnder?.map((child, i) => projectLegacyCard(child, lookup, mask, i)),
  };
}

import { CardInstanceRuntimeFieldsSchema } from '../../types/card/schemas';
import type { CardAbility } from '../../types/actions/publicTypes';
import { getAbilityInstanceId } from '../../types/card/abilityIdentity';
import type { CardDefinition, CardInstance, CardInstanceId } from '../../types/card/publicTypes';

export type CardDefinitionLookup = (
  cardNumber: CardDefinition['cardNumber'],
) => Readonly<CardDefinition> | undefined;

// A reducer or query runs synchronously. Restore its caller's lookup on nested
// simulations and exceptions. Only the host owns the registry.
let currentLookup: CardDefinitionLookup | undefined;
let hostLookup: CardDefinitionLookup | undefined;

/** Install the host's single immutable registry binding before accepting games.
 * The binding cannot be swapped while matches are running. */
export function installCardDefinitionLookup(lookup: CardDefinitionLookup): void {
  if (hostLookup && hostLookup !== lookup)
    throw new Error('Card definition lookup already installed');
  hostLookup = lookup;
}

export function withCardDefinitions<T>(lookup: CardDefinitionLookup, run: () => T): T {
  const previous = currentLookup;
  currentLookup = lookup;
  try {
    return run();
  } finally {
    currentLookup = previous;
  }
}

export function resolveCardDefinition(
  card: Readonly<CardDefinition> | CardInstance,
  lookup?: CardDefinitionLookup,
): Readonly<CardDefinition> {
  // Legacy saves and authored inputs already carry their printed values.
  if ('name' in card) return lookup?.(card.cardNumber) ?? card;
  const definition = (lookup ?? currentLookup ?? hostLookup)?.(card.cardNumber);
  if (!definition || definition.cardNumber !== card.cardNumber) {
    throw new Error('Missing or mismatched card definition for ' + card.cardNumber);
  }
  return definition;
}

export function optionalCardDefinition(
  card: CardInstance | Readonly<CardDefinition> | null | undefined,
) {
  return card ? resolveCardDefinition(card) : undefined;
}

/** Stored generation includes permanent gains already folded into a player view. */
export function getStoredEnergyGeneration(card: CardInstance): number {
  return (resolveCardDefinition(card).energyGeneration ?? 0) + (card.projectedPermanentEnergy ?? 0);
}

/** Data-driven selection rules may refer to either an instance or a printed field. */
export function getCardProperty(card: CardInstance, key: string): unknown {
  if (Object.hasOwn(card, key) || key === 'cardsUnder' || Object.hasOwn(CardInstanceRuntimeFieldsSchema.shape, key))
    return card[key as keyof CardInstance];
  const printed = resolveCardDefinition(card);
  return Object.hasOwn(printed, key) ? printed[key as keyof CardDefinition] : undefined;
}

type PrintedAbilitySource = Readonly<Pick<CardDefinition, 'abilities'>> | CardInstance;

export function getPrintedAbilities(
  card: PrintedAbilitySource | null | undefined,
): readonly CardAbility[] {
  if (!card) return [];
  if ('abilities' in card) return card.abilities ?? [];
  // Event-time views can carry printed facts without an ability tree.
  if ('name' in card) return [];
  return resolveCardDefinition(card).abilities.map((ability, index) => ({
    ...ability,
    id: getAbilityInstanceId(card.gameCardId, ability.id, index),
  }));
}

export function findPrintedAbilityById(
  card: PrintedAbilitySource | null | undefined,
  abilityId: string | undefined,
): CardAbility | undefined {
  return getPrintedAbilities(card).find((ability) => ability.id === abilityId);
}

/** Match an instance ID against an authored definition without modifying the definition. */
export function resolveDefinitionAbility(
  definition: Readonly<CardDefinition>,
  gameCardId: CardInstanceId,
  abilityInstanceId: string,
): CardAbility | undefined {
  const ability = getPrintedAbilities(definition).find(
    (candidate, index) =>
      getAbilityInstanceId(gameCardId, candidate.id, index) === abilityInstanceId,
  );
  return ability && { ...ability, id: abilityInstanceId };
}

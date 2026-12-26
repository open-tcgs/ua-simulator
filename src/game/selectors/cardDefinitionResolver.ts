import type { CardAbility } from '../../types/actions/publicTypes';
import { getAbilityInstanceId } from '../../types/card/abilityIdentity';
import type { CardDefinition, CardInstanceId } from '../../types/card/publicTypes';
import { getCardDefinitionId } from '../utils/card-access';

export type CardDefinitionLookup = (
  cardNumber: CardDefinition['cardNumber'],
) => Readonly<CardDefinition> | undefined;

/** Use the embedded definition unless the caller explicitly supplies a catalog. */
export function resolveCardDefinition(
  embedded: Readonly<CardDefinition>,
  lookup?: CardDefinitionLookup,
): Readonly<CardDefinition> {
  return lookup?.(getCardDefinitionId(embedded)) ?? embedded;
}

type PrintedAbilitySource = Readonly<Pick<CardDefinition, 'abilities'>>;

/** Embedded abilities keep their stored IDs, order, and action references. */
export function getPrintedAbilities(
  card: PrintedAbilitySource | null | undefined,
): readonly CardAbility[] {
  return card?.abilities ?? [];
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

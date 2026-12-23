import { nanoid } from 'nanoid';
import type { z } from 'zod';
import type { AbilityTimingSchema } from '../abilities';
import type { PartialKeywordSchema } from '../primitives';
import type { RecursiveCardNode } from './types';
import type { createCardRuntimeSchemas } from './runtimeSchema';
import { getAbilityInstanceId } from './abilityIdentity';

type RuntimeSchemas<TCardAbility> = ReturnType<
  typeof createCardRuntimeSchemas<
    z.ZodType<TCardAbility>,
    typeof AbilityTimingSchema,
    typeof PartialKeywordSchema
  >
>;

type CardInstantiationFields<TCardAbility> = z.infer<
  RuntimeSchemas<TCardAbility>['CardInstantiationFieldsSchema']
>;

type CardInstantiationInput<TCardAbility> = z.infer<
  RuntimeSchemas<TCardAbility>['CardInstantiationInputSchema']
>;

type RuntimeCardBase<
  TCardDefinition extends CardInstantiationInput<TCardAbility>,
  TCardAbility = unknown,
> = Omit<TCardDefinition, keyof CardInstantiationFields<TCardAbility> | 'cardsUnder'> &
  CardInstantiationFields<TCardAbility>;

type RuntimeCardNode<
  TCardDefinition extends CardInstantiationInput<TCardAbility>,
  TCardAbility = unknown,
> = RecursiveCardNode<RuntimeCardBase<TCardDefinition, TCardAbility>>;

export type CardInstance<
  TCardAbility = unknown,
  TCardDefinition extends CardInstantiationInput<TCardAbility> =
    CardInstantiationInput<TCardAbility>,
> = RuntimeCardNode<TCardDefinition, TCardAbility>;
export type CardsUnder<
  TCardAbility = unknown,
  TCardDefinition extends CardInstantiationInput<TCardAbility> =
    CardInstantiationInput<TCardAbility>,
> = RuntimeCardNode<TCardDefinition, TCardAbility>;
export type Card<
  TCardAbility = unknown,
  TCardDefinition extends CardInstantiationInput<TCardAbility> =
    CardInstantiationInput<TCardAbility>,
> = CardInstance<TCardAbility, TCardDefinition>;
type CardDefinitionIdentity = {
  cardNumber: unknown;
  name: unknown;
  aliases?: unknown;
  treatedAsNames?: unknown;
  alternateCardNumbers?: unknown;
};

export type CardDefinitionLike<
  TCardDefinition extends CardDefinitionIdentity = CardDefinitionIdentity,
> = Pick<
  TCardDefinition,
  'cardNumber' | 'name' | 'aliases' | 'treatedAsNames' | 'alternateCardNumbers'
>;
export type CardInstanceLike<
  TCardInstance extends { gameCardId: unknown } = { gameCardId: unknown },
> = Pick<TCardInstance, 'gameCardId'>;

export type CardsUnderDefinition<TCardDefinition = unknown> = RecursiveCardNode<TCardDefinition>;

function instantiateCardsUnder<
  TCardAbility extends { id?: string } = { id?: string },
  TCardDefinition extends CardInstantiationInput<TCardAbility> =
    CardInstantiationInput<TCardAbility>,
>(
  card: CardsUnderDefinition<TCardDefinition>,
  instanceId: string,
): CardsUnder<TCardAbility, TCardDefinition> {
  return {
    ...card,
    gameCardId: instanceId,
    visibility: 'public',
    tempKeywords: card.tempKeywords ?? {},
    tempBP: card.tempBP ?? 0,
    tempBPEffects: card.tempBPEffects ?? [],
    tempEnergyGeneration: card.tempEnergyGeneration ?? 0,
    tempAbilities: card.tempAbilities ?? [],
    suppressionEffects: card.suppressionEffects ?? [],
    abilities: (card.abilities ?? []).map((ability, index) => ({
      ...ability,
      id: getAbilityInstanceId(instanceId, ability.id, index),
    })),
    cardsUnder: (card.cardsUnder ?? []).map((nestedCard) =>
      instantiateCardsUnder(nestedCard, instanceId),
    ),
  } as unknown as CardsUnder<TCardAbility, TCardDefinition>;
}

export function instantiateCardDefinition<
  TCardAbility extends { id?: string } = { id?: string },
  TCardDefinition extends CardInstantiationInput<TCardAbility> =
    CardInstantiationInput<TCardAbility>,
>(
  definition: CardsUnderDefinition<TCardDefinition>,
  gameCardId: string = nanoid(),
): CardInstance<TCardAbility, TCardDefinition> {
  return instantiateCardsUnder<TCardAbility, TCardDefinition>(definition, gameCardId);
}

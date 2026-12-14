import { nanoid } from 'nanoid';
import type { z } from 'zod';
import type { AbilitySuppressionEffect } from './suppression';
import type { CardVisibility } from './visibility';
import { PartialKeywordSchema } from '../primitives';
import type { RecursiveCardNode } from './types';

type CardInstanceRuntimeFields<TCardAbility = unknown> = {
  gameCardId: string;
  visibility?: CardVisibility;
  drawnThisTurn?: boolean;
  tempKeywords: z.infer<typeof PartialKeywordSchema>;
  tempBP: number;
  tempBPEffects?: Array<{
    amount: number;
    duration: 'untilStartOfNextTurn';
    sourcePlayerId?: string;
  }>;
  tempEnergyGeneration?: number;
  tempAbilities?: TCardAbility[];
  suppressionEffects?: AbilitySuppressionEffect[];
};

type CardRuntimeDefinition<TCardAbility = unknown> = {
  abilities?: TCardAbility[];
  tempKeywords?: z.infer<typeof PartialKeywordSchema>;
  tempBP?: number;
  tempBPEffects?: Array<{
    amount: number;
    duration: 'untilStartOfNextTurn';
    sourcePlayerId?: string;
  }>;
  tempEnergyGeneration?: number;
  tempAbilities?: TCardAbility[];
  suppressionEffects?: AbilitySuppressionEffect[];
};

type RuntimeCardBase<
  TCardDefinition extends CardRuntimeDefinition<TCardAbility>,
  TCardAbility = unknown,
> = Omit<TCardDefinition, keyof CardInstanceRuntimeFields<TCardAbility> | 'cardsUnder'> &
  CardInstanceRuntimeFields<TCardAbility>;

type RuntimeCardNode<
  TCardDefinition extends CardRuntimeDefinition<TCardAbility>,
  TCardAbility = unknown,
> = RecursiveCardNode<RuntimeCardBase<TCardDefinition, TCardAbility>>;

export type CardInstance<
  TCardAbility = unknown,
  TCardDefinition extends CardRuntimeDefinition<TCardAbility> = CardRuntimeDefinition<TCardAbility>,
> = RuntimeCardNode<TCardDefinition, TCardAbility>;
export type CardsUnder<
  TCardAbility = unknown,
  TCardDefinition extends CardRuntimeDefinition<TCardAbility> = CardRuntimeDefinition<TCardAbility>,
> = RuntimeCardNode<TCardDefinition, TCardAbility>;
export type Card<
  TCardAbility = unknown,
  TCardDefinition extends CardRuntimeDefinition<TCardAbility> = CardRuntimeDefinition<TCardAbility>,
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
  TCardDefinition extends CardRuntimeDefinition<TCardAbility> = CardRuntimeDefinition<TCardAbility>,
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
      id: `${ability.id || `ability-${index}`}-${instanceId}`,
    })),
    cardsUnder: (card.cardsUnder ?? []).map((nestedCard) =>
      instantiateCardsUnder(nestedCard, instanceId),
    ),
  } as unknown as CardsUnder<TCardAbility, TCardDefinition>;
}

export function instantiateCardDefinition<
  TCardAbility extends { id?: string } = { id?: string },
  TCardDefinition extends CardRuntimeDefinition<TCardAbility> = CardRuntimeDefinition<TCardAbility>,
>(
  definition: CardsUnderDefinition<TCardDefinition>,
  gameCardId: string = nanoid(),
): CardInstance<TCardAbility, TCardDefinition> {
  return instantiateCardsUnder<TCardAbility, TCardDefinition>(definition, gameCardId);
}

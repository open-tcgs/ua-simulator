import { z } from 'zod';
import type { RecursiveCardNode } from './types';
import type {
  Card as RuntimeCard,
  CardDefinitionLike as RuntimeCardDefinitionLike,
  CardInstance as RuntimeCardInstance,
  CardInstanceLike as RuntimeCardInstanceLike,
  CardsUnder as RuntimeCardsUnder,
} from './runtime';
import { BaseCardDefinitionSchema, CardInstanceRuntimeFieldsSchema } from './schemas';
import type { CardAbility } from '../actions/publicTypes';

type BaseCardDefinition = z.infer<typeof BaseCardDefinitionSchema>;

export type CardsUnderDefinition = RecursiveCardNode<BaseCardDefinition>;
export type CardDefinition = RecursiveCardNode<BaseCardDefinition>;
export type CardInstanceRuntimeFields = z.infer<typeof CardInstanceRuntimeFieldsSchema>;
export type CardInstance = RuntimeCardInstance<CardAbility, CardDefinition>;
export type CardsUnder = RuntimeCardsUnder<CardAbility, CardDefinition>;
export type Card = RuntimeCard<CardAbility, CardDefinition>;
export type CardDefinitionLike = RuntimeCardDefinitionLike<CardDefinition>;
export type CardInstanceLike = RuntimeCardInstanceLike<CardInstance>;
export type CardInstanceId = CardInstance['gameCardId'];
export type CardInstanceList = CardInstance[];
export type SiteCard = CardInstance & { type: 'site'; canGoOnFrontLine: false };
export type EventCard = CardInstance & { type: 'event' };
export type CharacterCard = CardInstance & { type: 'character' };

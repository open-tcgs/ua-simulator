import { z } from 'zod';
import type { RecursiveCardNode } from './types';
import type {
  Card as RuntimeCard,
  CardDefinitionLike as RuntimeCardDefinitionLike,
  CardInstanceLike as RuntimeCardInstanceLike,
} from './runtime';
import { BaseCardDefinitionSchema, CardInstanceSchema, CardInstanceRuntimeFieldsSchema } from './schemas';
import type { CardAbility } from '../actions/publicTypes';

type BaseCardDefinition = z.infer<typeof BaseCardDefinitionSchema>;

export type CardsUnderDefinition = RecursiveCardNode<BaseCardDefinition>;
export type CardDefinition = RecursiveCardNode<BaseCardDefinition>;
export type CardInstanceRuntimeFields = z.infer<typeof CardInstanceRuntimeFieldsSchema>;
export type CardInstance = z.infer<typeof CardInstanceSchema>;
export type CardsUnder = CardInstance;
export type Card = RuntimeCard<CardAbility, CardDefinition>;
export type CardDefinitionLike = RuntimeCardDefinitionLike<CardDefinition>;
export type CardInstanceLike = RuntimeCardInstanceLike<CardInstance>;
export type CardInstanceId = CardInstance['gameCardId'];
export type CardInstanceList = CardInstance[];
export type SiteCard = Card & { type: 'site'; canGoOnFrontLine: false };
export type EventCard = Card & { type: 'event' };
export type CharacterCard = Card & { type: 'character' };

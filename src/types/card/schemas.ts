import { z } from 'zod';
import { AbilityTimingSchema } from '../abilities';
import { PartialKeywordSchema } from '../primitives';
import { CardColorSchema, CardRaritySchema, CardTypeSchema } from './properties';
import { PlayRestrictionSchema } from './playRestriction';
import { CombatRestrictionSchema } from '../actions/abilityShared';
import { CardAbilitySchema } from '../actions/schemas';
import { createCardSchemas } from './schema';
import { ApCardSchema } from './apCard';

export const {
  BaseCardDefinitionSchema,
  BaseCardSchema,
  CardDefinitionSchema,
  CardsUnderDefinitionSchema,
  CardSchema,
  CardInstanceRuntimeFieldsSchema,
  CardInstanceSchema,
  LegacyCardInstanceSchema,
} = createCardSchemas({
  AbilityTimingSchema,
  CardAbilitySchema,
  CardColorSchema,
  CardRaritySchema,
  CardTypeSchema,
  CombatRestrictionSchema,
  PartialKeywordSchema,
  PlayRestrictionSchema,
});

/** Schema for persisted card data, including Action Point cards. */
export const AnyCardSchema = z.union([CardSchema, ApCardSchema]);

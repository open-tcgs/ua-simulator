import {
  EffectiveTypeChoiceKeySchema,
  EffectiveTypeUseSchema,
} from '../../actions/effectiveTypeChoice';
import { z } from 'zod';
import { CardTypeSchema } from '../../card/properties';
import { ZonesSchema } from '../../primitives';
import { CardRestrictionsSchema } from '../../rules/restrictions';

export const EffectiveCardTypeFieldEffectSchema = z.object({
  type: z.literal('effectiveCardType'),
  effectiveType: CardTypeSchema,
  restrictions: CardRestrictionsSchema,
  abilitySourceRestrictions: CardRestrictionsSchema.optional(),
  targetZones: z.array(ZonesSchema).min(1),
  sourceCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'permanent']),
});

export type EffectiveCardTypeFieldEffect = z.infer<typeof EffectiveCardTypeFieldEffectSchema>;

export const EffectiveTypeChoiceFieldEffectSchema = z.object({
  type: z.literal('effectiveTypeChoice'),
  sourceCardId: z.string(),
  playerId: z.string(),
  choiceKey: EffectiveTypeChoiceKeySchema,
  use: EffectiveTypeUseSchema,
  duration: z.literal('turn'),
});

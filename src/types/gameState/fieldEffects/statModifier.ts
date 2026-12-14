import { z } from 'zod';
import { AbilityTimingSchema } from '../../abilities';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { CardConditionSchema } from '../../rules/conditions';
export const StatModifierFieldEffectSchema = z.object({
  type: z.literal('statModifier'),
  stat: z.literal('bp'),
  amount: z.number(),
  targetRestrictions: CardRestrictionsSchema,
  conditions: z.array(CardConditionSchema).optional(),
  sourceCardId: z.string(),
  sourceAbilityId: z.string(),
  sourceTiming: AbilityTimingSchema,
  playerId: z.string(),
  duration: z.literal('whileSourceOnField'),
});
export type StatModifierFieldEffect = z.infer<typeof StatModifierFieldEffectSchema>;

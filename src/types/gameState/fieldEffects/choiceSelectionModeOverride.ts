import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { AbilityTimingSchema } from '../../abilities';
export const ChoiceSelectionModeOverrideFieldEffectSchema = z.object({
  type: z.literal('choiceSelectionModeOverride'),
  id: z.string().optional(),
  from: z.literal('chooseOne'),
  to: z.enum(['chooseAll', 'chooseTwo']),
  restrictions: CardRestrictionsSchema.optional(),
  sourceCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'permanent', 'untilStartOfNextTurn']),
  useLimit: z.number().optional(),
  optionalOnUse: z.boolean().optional(),
  abilityTiming: AbilityTimingSchema.optional(),
});
export type ChoiceSelectionModeOverrideFieldEffect = z.infer<
  typeof ChoiceSelectionModeOverrideFieldEffectSchema
>;

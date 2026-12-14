import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
export const ModifyEnergyGenerationFieldEffectSchema = z.object({
  type: z.literal('modifyEnergyGeneration'),
  value: z.number(),
  targetRestrictions: CardRestrictionsSchema,
  sourceCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'permanent', 'untilStartOfNextTurn']),
});
export type ModifyEnergyGenerationFieldEffect = z.infer<
  typeof ModifyEnergyGenerationFieldEffectSchema
>;

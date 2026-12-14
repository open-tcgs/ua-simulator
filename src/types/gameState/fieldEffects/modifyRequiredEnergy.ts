import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
export const ModifyRequiredEnergyFieldEffectSchema = z.object({
  type: z.literal('modifyRequiredEnergy'),
  value: z.number(),
  targetRestrictions: CardRestrictionsSchema,
  sourceCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'permanent', 'untilStartOfNextTurn']),
});
export type ModifyRequiredEnergyFieldEffect = z.infer<typeof ModifyRequiredEnergyFieldEffectSchema>;

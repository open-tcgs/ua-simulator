import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
export const FrontLineEnergyFieldEffectSchema = z.object({
  type: z.literal('frontLineEnergy'),
  targetRestrictions: CardRestrictionsSchema,
  sourceCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'permanent', 'untilStartOfNextTurn']),
});
export type FrontLineEnergyFieldEffect = z.infer<typeof FrontLineEnergyFieldEffectSchema>;

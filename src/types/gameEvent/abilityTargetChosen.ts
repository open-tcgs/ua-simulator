import { z } from 'zod';
import { AbilityTimingSchema } from '../abilities';

export const AbilityTargetChosenEventSchema = z
  .object({
    type: z.literal('abilityTargetChosen'),
    playerId: z.string(),
    targetCardId: z.string(),
    targetPlayerId: z.string(),
    sourceCardId: z.string(),
    sourceAbilityId: z.string().optional(),
    sourcePlayerId: z.string(),
    actionType: z.string(),
    timing: AbilityTimingSchema.optional(),
  })
  .strict();

export type AbilityTargetChosenEvent = z.infer<typeof AbilityTargetChosenEventSchema>;

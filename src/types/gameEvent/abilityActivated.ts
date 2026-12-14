import { z } from 'zod';
import { AbilityTimingSchema } from '../abilities';
import { AbilityCostSchema } from '../abilities/cost';

export const AbilityActivatedEventSchema = z
  .object({
    type: z.literal('abilityActivated'),
    abilityId: z.string(),
    playerId: z.string(),
    timing: AbilityTimingSchema,
    sourceCardId: z.string().optional(),
    originalCost: AbilityCostSchema.optional(),
  })
  .strict();

export type AbilityActivatedEvent = z.infer<typeof AbilityActivatedEventSchema>;

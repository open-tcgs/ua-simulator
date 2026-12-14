import { z } from 'zod';
import { EffectDurationSchema } from '../../actions/duration';

export const EnergyGenerationMultiplierFieldEffectSchema = z.object({
  type: z.literal('energyGenerationMultiplier'),
  multiplier: z.number(),
  playerId: z.string(),
  duration: EffectDurationSchema.optional(),
  sourceCardId: z.string().optional(),
});

export type EnergyGenerationMultiplierFieldEffect = z.infer<
  typeof EnergyGenerationMultiplierFieldEffectSchema
>;

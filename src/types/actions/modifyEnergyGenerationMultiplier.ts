import { z } from 'zod';
import { EffectDurationSchema } from './duration';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const ModifyEnergyGenerationMultiplierActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('modifyEnergyGenerationMultiplier'),
  multiplier: z.number().int().positive(),
  duration: EffectDurationSchema.optional(),
});

export type ModifyEnergyGenerationMultiplierAction = z.infer<
  typeof ModifyEnergyGenerationMultiplierActionSchema
>;

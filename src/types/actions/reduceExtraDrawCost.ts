import { z } from 'zod';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const ReduceExtraDrawCostActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('reduceExtraDrawCost'),
  target: NonCausalEffectTargetSchema.optional(),
  amount: z.number().optional(),
  duration: EffectDurationSchema.optional(),
});

export type ReduceExtraDrawCostAction = z.infer<typeof ReduceExtraDrawCostActionSchema>;

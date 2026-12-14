import { z } from 'zod';
import { EffectDurationSchema } from './duration';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const BpRangeTargetFieldSchema = z.enum(['self', 'opponent', 'any']);
export const UnlimitedBpRangeSchema = z.literal('unlimited');

export const ModifyNextBpRangeActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('modifyNextBpRange'),
  amount: z.number(),
  targetField: BpRangeTargetFieldSchema.optional(),
  duration: EffectDurationSchema.optional(),
  useLimit: UnlimitedBpRangeSchema.optional(),
}).refine((action) => action.useLimit === undefined || (action.duration ?? 'turn') === 'turn', {
  path: ['duration'],
  message: 'An unlimited BP range bonus must expire this turn.',
});

export type ModifyNextBpRangeAction = z.infer<typeof ModifyNextBpRangeActionSchema>;

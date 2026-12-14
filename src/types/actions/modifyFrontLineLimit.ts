import { z } from 'zod';
import { EffectDurationSchema } from './duration';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const ModifyFrontLineLimitActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('modifyFrontLineLimit'),
  amount: z.number(),
  duration: EffectDurationSchema.optional(),
});

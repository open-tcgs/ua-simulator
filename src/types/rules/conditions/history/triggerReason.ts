import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const TriggerReasonConditionSchema = shapedObject({
  type: z.literal('triggerReason'),
  value: z.union([z.string(), z.number(), z.boolean()]),
});

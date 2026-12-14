import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { OperatorSchema } from '../shared';

export const BpMinConditionSchema = shapedObject({
  type: z.literal('bpMin'),
  operator: OperatorSchema.optional(),
  value: z.number(),
  savedBpReferenceKey: z.string().min(1).optional(),
});

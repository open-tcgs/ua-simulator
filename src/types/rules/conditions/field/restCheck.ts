import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { OperatorSchema } from '../shared';

export const RestCheckConditionSchema = shapedObject({
  type: z.literal('restCheck'),
  operator: OperatorSchema.optional(),
  value: z.number().optional(),
});

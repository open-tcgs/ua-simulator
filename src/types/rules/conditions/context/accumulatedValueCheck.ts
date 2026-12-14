import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { OperatorSchema } from '../shared';

export const AccumulatedValueCheckConditionSchema = shapedObject({
  type: z.literal('accumulatedValueCheck'),
  property: z.literal('energySum'),
  operator: OperatorSchema,
  value: z.number(),
});

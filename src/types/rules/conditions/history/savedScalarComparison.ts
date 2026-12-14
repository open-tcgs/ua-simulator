import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { OperatorSchema } from '../shared';

export const SavedScalarComparisonConditionSchema = shapedObject({
  type: z.literal('savedScalarComparison'),
  resultKey: z.string(),
  operator: OperatorSchema,
  attribute: z.literal('requiredEnergy').optional(),
});

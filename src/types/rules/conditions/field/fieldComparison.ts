import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { OperatorSchema } from '../shared';

export const FieldComparisonConditionSchema = shapedObject({
  type: z.literal('fieldComparison'),
  operator: OperatorSchema,
  value: z.string(),
  restrictions: shapedObject({
    type: z.literal('character'),
    isResting: z.boolean(),
  }).optional(),
}).refine((condition) => !condition.restrictions || condition.value === 'frontLine', {
  message: 'Character state filters require a frontLine comparison',
});

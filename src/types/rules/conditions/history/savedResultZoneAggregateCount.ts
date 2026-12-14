import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import {
  CardRestrictionsSchema,
  ConditionTargetFieldSchema,
  OperatorSchema,
  ZoneAggregateAttributeSchema,
} from '../shared';

export const SavedResultZoneAggregateCountConditionSchema = shapedObject({
  type: z.literal('savedResultZoneAggregateCount'),
  resultKey: z.string(),
  operator: OperatorSchema,
  value: z.number(),
  zones: z
    .array(z.enum(['frontLine', 'energyLine']))
    .min(1)
    .optional(),
  targetField: ConditionTargetFieldSchema.optional(),
  mode: z.enum(['count', 'distinct']).optional(),
  distinctBy: ZoneAggregateAttributeSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

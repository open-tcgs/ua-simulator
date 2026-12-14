import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import {
  CardRestrictionsSchema,
  ConditionTargetFieldSchema,
  OperatorSchema,
  ZoneCheckPropertySchema,
} from '../shared';

export const ZoneCheckConditionSchema = shapedObject({
  type: z.literal('zoneCheck'),
  value: z.string(),
  operator: OperatorSchema.optional(),
  count: z.number().optional(),
  countReference: z.literal('frontLineLimit').optional(),
  checkProperty: ZoneCheckPropertySchema.optional(),
  targetField: ConditionTargetFieldSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

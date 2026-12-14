import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import {
  CardRestrictionsSchema,
  OperatorSchema,
  ZoneCountFieldSchema,
  ZonesSchema,
} from '../shared';

export const ZoneCountConditionSchema = shapedObject({
  type: z.literal('zoneCount'),
  operator: OperatorSchema,
  value: z.number(),
  zones: z.array(ZonesSchema).min(1),
  fields: z.array(ZoneCountFieldSchema).min(1).optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

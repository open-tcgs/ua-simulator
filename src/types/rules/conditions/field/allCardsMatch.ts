import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { CardRestrictionsSchema, ConditionTargetFieldSchema, ZonesSchema } from '../shared';

export const AllCardsMatchConditionSchema = shapedObject({
  type: z.literal('allCardsMatch'),
  zones: z.array(ZonesSchema).optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  targetField: ConditionTargetFieldSchema.optional(),
});

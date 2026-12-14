import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { CardRestrictionsSchema, OperatorSchema } from '../shared';
import { CompletedPlayFilterSchema } from './savedResultCardMatch';

export const SavedResultCountConditionSchema = shapedObject({
  type: z.literal('savedResultCount'),
  resultKey: z.string(),
  playEvent: CompletedPlayFilterSchema.optional(),
  operator: OperatorSchema,
  value: z.number(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

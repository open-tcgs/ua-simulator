import { z } from 'zod';
import { shapedObject, ZonesSchema } from '../../../primitives';
import { CardRestrictionsSchema } from '../shared';

export const CompletedPlayFilterSchema = z.strictObject({
  fromZone: ZonesSchema.optional(),
  raid: z.boolean().optional(),
});
export type CompletedPlayFilter = z.infer<typeof CompletedPlayFilterSchema>;

export const SavedResultCardMatchConditionSchema = shapedObject({
  type: z.literal('savedResultCardMatch'),
  resultKey: z.string(),
  playEvent: CompletedPlayFilterSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

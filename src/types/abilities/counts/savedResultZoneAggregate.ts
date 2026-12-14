import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { ZoneAggregateAttributeSchema } from '../../primitives';
import { DynamicCountBaseShape } from './base';

export const SavedResultZoneAggregateCountSchema = z.object({
  ...DynamicCountBaseShape,
  source: z.literal('savedResultZoneAggregate'),
  resultKey: z.string(),
  zones: z
    .array(z.enum(['frontLine', 'energyLine']))
    .min(1)
    .optional(),
  targetField: z.enum(['self', 'opponent', 'any']).optional(),
  mode: z.enum(['count', 'distinct']).optional(),
  distinctBy: ZoneAggregateAttributeSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type SavedResultZoneAggregateCount = z.infer<typeof SavedResultZoneAggregateCountSchema>;

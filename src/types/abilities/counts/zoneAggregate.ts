import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { ZoneAggregateAttributeSchema, ZoneAggregateZoneSchema } from '../../primitives';
import { DynamicCountBaseShape } from './base';

export const ZoneAggregateCountSchema = z
  .object({
    ...DynamicCountBaseShape,
    source: z.literal('zoneAggregate'),
    zone: ZoneAggregateZoneSchema,
    targetField: z.enum(['self', 'opponent', 'any']).optional(),
    mode: z.enum(['count', 'distinct']).optional(),
    distinctBy: z.enum([...ZoneAggregateAttributeSchema.options, 'triggerType']).optional(),
    restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  })
  .refine((count) => count.distinctBy !== 'triggerType' || count.mode === 'distinct', {
    path: ['mode'],
    message: 'Trigger type counting requires distinct mode',
  });

/** Threshold-only source. Do not mix energy totals with card or undercard counts. */
export const FieldRequiredEnergySumSchema = z.strictObject({
  source: z.literal('zoneAggregate'),
  zone: z.literal('field'),
  targetField: z.literal('self'),
  mode: z.literal('sum'),
  property: z.literal('requiredEnergy'),
  restrictions: z.strictObject({ type: z.literal('character') }),
});
export type FieldRequiredEnergySum = z.infer<typeof FieldRequiredEnergySumSchema>;

export type ZoneAggregateCount = z.infer<typeof ZoneAggregateCountSchema>;

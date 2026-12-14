import { z } from 'zod';
import { AggregateParentZoneSchema, AggregateSourceTargetFieldSchema } from './aggregateFieldCount';
import { AggregateCardRestrictionsSchema } from './aggregateCardRestrictions';

export const UnderCardAggregateCountSourceSchema = z
  .object({
    source: z.literal('underCardAggregate'),
    targetField: AggregateSourceTargetFieldSchema,
    parentZones: z.array(AggregateParentZoneSchema).min(1),
    parentRestrictions: AggregateCardRestrictionsSchema.optional(),
    underCardRestrictions: AggregateCardRestrictionsSchema.optional(),
  })
  .strict();

export type UnderCardAggregateCountSource = z.infer<typeof UnderCardAggregateCountSourceSchema>;

import { z } from 'zod';
import { AggregateCardRestrictionsSchema } from './aggregateCardRestrictions';

export const AggregateSourceTargetFieldSchema = z.enum(['self', 'opponent', 'any']);
export const AggregateParentZoneSchema = z.enum(['frontLine', 'energyLine']);

export const FieldAggregateCountSourceSchema = z
  .object({
    source: z.literal('fieldCount'),
    targetField: AggregateSourceTargetFieldSchema,
    zones: z.array(AggregateParentZoneSchema).min(1).optional(),
    restrictions: AggregateCardRestrictionsSchema.optional(),
    /** Count distinct card names among the matching cards instead of cards. */
    distinctNames: z.boolean().optional(),
  })
  .strict();

export type AggregateSourceTargetField = z.infer<typeof AggregateSourceTargetFieldSchema>;
export type AggregateParentZone = z.infer<typeof AggregateParentZoneSchema>;
export type FieldAggregateCountSource = z.infer<typeof FieldAggregateCountSourceSchema>;

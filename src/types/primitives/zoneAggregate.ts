import z from 'zod';
import { ZonesSchema } from './concepts';

export const ZoneAggregateZoneSchema = z.union([ZonesSchema, z.literal('field')]);
export const ZoneAggregateAttributeSchema = z.enum([
  'requiredEnergy',
  'power',
  'apCost',
  'name',
  'cardNumber',
  'color',
  'type',
  'affinities',
]);

export type ZoneAggregateZone = z.infer<typeof ZoneAggregateZoneSchema>;
export type ZoneAggregateAttribute = z.infer<typeof ZoneAggregateAttributeSchema>;

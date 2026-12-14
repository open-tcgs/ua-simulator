import z from 'zod';
export { z };
import {
  OperatorSchema,
  ZonesSchema,
  ZoneAggregateAttributeSchema,
  ZoneAggregateZoneSchema,
} from '../../primitives';
export { OperatorSchema, ZonesSchema, ZoneAggregateAttributeSchema, ZoneAggregateZoneSchema };
export { AbilityTimingSchema, TriggerTypeSchema } from '../../abilities';
export { CardTypeSchema, CardColorSchema } from '../../card/properties';
export { CardVisibilitySchema } from '../../card/visibility';
export {
  DynamicSharedCountSourceSchema,
  FieldAggregateCountSourceSchema,
  UnderCardAggregateCountSourceSchema,
} from '../../abilities/counts';
export { KeywordSchema } from '../../primitives';

export const LastMovedCardComparableAttributeSchema = z.enum([
  'requiredEnergy',
  'basePower',
  'power',
]);
export type LastMovedCardComparableAttribute = z.infer<
  typeof LastMovedCardComparableAttributeSchema
>;
export const ChosenCardComparablePropertySchema = z.enum(['name', 'requiredEnergy', 'cardNumber']);
export type ChosenCardComparableProperty = z.infer<typeof ChosenCardComparablePropertySchema>;
export const SourceCardComparablePropertySchema = z.enum(['cardNumber', 'currentBp']);
export type SourceCardComparableProperty = z.infer<typeof SourceCardComparablePropertySchema>;
export const NamePatternSchema = z.union([
  z.string(),
  z.object({ type: z.literal('exact'), value: z.string() }),
  z.object({ type: z.literal('regex'), value: z.string() }),
]);
export type NamePattern = z.infer<typeof NamePatternSchema>;
export const StatComparisonSchema = z
  .object({
    stat: z.literal('bp'),
    op: OperatorSchema,
    value: z.union([z.enum(['base', 'current']), z.number()]),
  })
  .strict();
export type StatComparison = z.infer<typeof StatComparisonSchema>;

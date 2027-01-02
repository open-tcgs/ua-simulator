import { DynamicCountSchema } from '../../abilities/counts/schema';
import {
  z,
  DynamicSharedCountSourceSchema,
  FieldAggregateCountSourceSchema,
  UnderCardAggregateCountSourceSchema,
  ZoneAggregateAttributeSchema,
  ZoneAggregateZoneSchema,
} from './shared';
import { CardRestrictionsSchema } from './schema';

type ObjectBuilder = <T extends z.ZodRawShape>(shape: T) => z.ZodObject<T>;

export function createDynamicThresholdSchema(object: ObjectBuilder = z.object) {
  const DynamicBpAggregateSourceSchema = object({
    perCount: z.number(),
    source: DynamicSharedCountSourceSchema,
    restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    /** fieldCount only: count distinct card names among the matching cards instead of cards. */
    distinctNames: z.boolean().optional(),
  });
  const DynamicBpZoneAggregateSourceSchema = object({
    perCount: z.number(),
    source: z.literal('zoneAggregate'),
    zone: ZoneAggregateZoneSchema,
    targetField: z.enum(['self', 'opponent', 'any']).optional(),
    mode: z.enum(['count', 'distinct']).optional(),
    distinctBy: ZoneAggregateAttributeSchema.optional(),
    restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  });
  const DynamicBpSavedResultZoneAggregateSourceSchema = object({
    perCount: z.number(),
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
  const DynamicBpSourceSchema = z.union([
    FieldAggregateCountSourceSchema.extend({ perCount: z.number() }),
    UnderCardAggregateCountSourceSchema.extend({ perCount: z.number() }),
    DynamicBpAggregateSourceSchema,
    DynamicBpZoneAggregateSourceSchema,
    DynamicBpSavedResultZoneAggregateSourceSchema,
  ]);
  return object({
    baseValue: z.number(),
    perCount: z.number(),
    source: DynamicSharedCountSourceSchema,
    restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    /** fieldCount only: count distinct card names among the matching cards instead of cards. */
    distinctNames: z.boolean().optional(),
  })
    .or(
      z.strictObject({
        source: z.literal('dynamicCount'),
        count: z.lazy(() => DynamicCountSchema),
      }),
    )
    .or(DynamicBpZoneAggregateSourceSchema.extend({ baseValue: z.number() }))
    .or(DynamicBpSavedResultZoneAggregateSourceSchema.extend({ baseValue: z.number() }))
    .or(
      z.strictObject({
        source: z.literal('savedResultBpSum'),
        resultKey: z.string().trim().min(1),
      }),
    )
    .or(z.strictObject({ baseValue: z.number(), sources: z.array(DynamicBpSourceSchema).min(1) }))
    .or(
      z.strictObject({
        source: z.literal('savedBpReference'),
        resultKey: z.string().min(1),
        multiplier: z.number().optional(),
      }),
    )
    .or(
      z.strictObject({
        source: z.literal('lastMovedCard'),
        attribute: z.enum(['requiredEnergy', 'power', 'apCost', 'currentBp']),
        multiplier: z.number().optional(),
      }),
    )
    .or(
      z.strictObject({
        source: z.literal('sourceCurrentBp'),
        multiplier: z.number().optional(),
        offset: z.number().optional(),
      }),
    );
}

/** Strict only for the repaired effective-required-energy restriction. */
export const DynamicThresholdSchema = createDynamicThresholdSchema(z.strictObject);
/** Legacy BP behavior: preserve its historical stripping of unknown fields. */
export const LegacyDynamicThresholdSchema = createDynamicThresholdSchema(z.object);

export const dynamicBpMaxRestrictionShape = {
  dynamicBpMax: LegacyDynamicThresholdSchema.optional(),
};

export type DynamicThreshold = z.infer<typeof DynamicThresholdSchema>;

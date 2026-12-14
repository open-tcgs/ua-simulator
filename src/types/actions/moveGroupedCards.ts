import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { ActionZonesSchema, ZonesSchema } from '../primitives';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const MoveGroupedCardsGroupSchema = shapedObject({
  restrictions: z.lazy(() => CardRestrictionsSchema),
});

export const MoveGroupedCardsActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('moveGroupedCards'),
  target: NonCausalEffectTargetSchema.optional(),
  sourceZone: ZonesSchema,
  destinationZone: ActionZonesSchema,
  groups: z.array(MoveGroupedCardsGroupSchema).min(2),
  selectionRelation: z.literal('equalCounts'),
  minPerGroup: z.number().int().min(0).optional(),
  maxPerGroup: z.number().int().min(0).optional(),
});

export type MoveGroupedCardsAction = z.infer<typeof MoveGroupedCardsActionSchema>;

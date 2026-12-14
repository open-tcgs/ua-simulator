import { z } from 'zod';
import { DeckEdgeSchema } from '../primitives/deckEdge';
import { DynamicCountSchema } from '../abilities/counts';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape, ConditionalCountSchema } from './base';

export const DrawChoiceSchema = z
  .object({
    min: z.number().int().nonnegative(),
    max: z.number().int().nonnegative().optional(),
    label: z.string().optional(),
  })
  .strict()
  .refine((value) => value.max === undefined || value.max >= value.min, {
    message: 'drawChoice.max must be greater than or equal to drawChoice.min',
    path: ['max'],
  });

export const DrawActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('draw'),
  targetPlayer: z.enum(['self', 'opponent', 'lastChosenOwner']).optional(),
  count: z.number().optional(),
  dynamicCount: z.lazy(() => DynamicCountSchema).optional(),
  conditionalCount: ConditionalCountSchema.optional(),
  destinationZone: z.enum(['hand', 'life']).optional(),
  sourceEdge: DeckEdgeSchema.optional(),
  drawChoice: DrawChoiceSchema.optional(),
});

export type DrawAction = z.infer<typeof DrawActionSchema>;

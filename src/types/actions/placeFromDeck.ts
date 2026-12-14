import { z } from 'zod';
import { DeckEdgeSchema } from '../primitives/deckEdge';
import { DynamicCountSchema } from '../abilities/counts';
import { ActionZonesSchema } from '../primitives';
import { CardVisibilitySchema } from '../card/visibility';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';
import { AttachmentHostSchema } from './deckWindow';

export const PlaceFromDeckActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('placeFromDeck'),
  count: z.number().optional(),
  dynamicCount: z.lazy(() => DynamicCountSchema).optional(),
  sourceEdge: DeckEdgeSchema.optional(),
  destinationZone: ActionZonesSchema,
  saveResultAs: z.string().trim().min(1).optional(),
  grantPlayPermission: shapedObject({ duration: z.literal('turn') }).optional(),
  destinationTarget: z.lazy(() => AttachmentHostSchema).optional(),
  visibility: CardVisibilitySchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
}).superRefine((action, context) => {
  if (action.count !== undefined && action.dynamicCount) {
    context.addIssue({
      code: 'custom',
      path: ['dynamicCount'],
      message: 'Use a fixed count or a dynamic count.',
    });
  }
  if (action.destinationTarget === 'causalSource' && action.destinationZone !== 'under') {
    context.addIssue({
      code: 'custom',
      path: ['destinationTarget'],
      message: 'A causal placement host requires an under destination.',
    });
  }
  if (action.grantPlayPermission && action.destinationZone !== 'removal') {
    context.addIssue({
      code: 'custom',
      path: ['grantPlayPermission'],
      message: 'grantPlayPermission requires destinationZone removal',
    });
  }
});

export type PlaceFromDeckAction = z.infer<typeof PlaceFromDeckActionSchema>;

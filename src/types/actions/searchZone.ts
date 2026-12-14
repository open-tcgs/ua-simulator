import { z } from 'zod';
import { ActionZonesSchema } from '../primitives';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape, SavedResultTargetShape } from './base';

export const SearchZoneActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  ...SavedResultTargetShape,
  type: z.literal('searchZone'),
  target: NonCausalEffectTargetSchema.optional(),
  count: z.number().optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  destinationZone: ActionZonesSchema,
  showEmptySelection: z.literal(true).optional(),
}).superRefine((action, context) => {
  if (
    action.showEmptySelection &&
    (action.restrictions?.minSelection !== 0 ||
      action.restrictions.allowedSelectionCounts?.includes(0) === false ||
      action.isInteractive === false ||
      (action.target !== 'choice' && action.target !== 'opponentChoice'))
  ) {
    context.addIssue({
      code: 'custom',
      path: ['showEmptySelection'],
      message: 'The empty selection requires an interactive search that allows zero targets',
    });
  }
});

export type SearchZoneAction = z.infer<typeof SearchZoneActionSchema>;

import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

const LineMoveOutcomeSchema = z.discriminatedUnion('kind', [
  shapedObject({
    sourceId: z.string(),
    kind: z.literal('move'),
  }),
  shapedObject({
    sourceId: z.string(),
    kind: z.literal('swap'),
    partnerId: z.string(),
  }),
]);

export const LineMoveActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('lineMove'),
  target: NonCausalEffectTargetSchema,
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  mode: z.literal('moveOrSwap'),
  /** Require the partner's current BP to exceed the selected source's BP. */
  swapPartnerBp: z.literal('higher').optional(),
  /** Allow the controller to remove an occupant before an ordinary move into a full line. */
  allowFieldReplacement: z.literal(true).optional(),
  lineMoveOutcomes: z.array(LineMoveOutcomeSchema).optional(),
  /** Resolve the complete saved selection, including any swap partners, in one batch. */
  simultaneous: z.literal(true).optional(),
}).refine(
  (action) =>
    !action.simultaneous ||
    (action.target === 'choice' &&
      action.restrictions?.targetField === 'self' &&
      !!action.restrictions.savedResultKey?.trim() &&
      !action.allowFieldReplacement),
  {
    path: ['simultaneous'],
    message:
      'Simultaneous line moves require a saved selection on your own field without displacement.',
  },
);

export type LineMoveOutcome = z.infer<typeof LineMoveOutcomeSchema>;
export type LineMoveAction = z.infer<typeof LineMoveActionSchema>;

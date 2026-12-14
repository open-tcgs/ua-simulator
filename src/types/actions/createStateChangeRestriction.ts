import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const CreateStateChangeRestrictionActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('createStateChangeRestriction'),
  target: NonCausalEffectTargetSchema,
  restrictionKind: z.enum(['preventAutomaticReady', 'preventReady']),
  fromState: z.literal('resting'),
  toState: z.literal('active'),
  duringPhases: z.array(z.enum(['start', 'end'])).min(1),
  duration: z.enum([
    'whileSourceOnField',
    'whileSourceOnFrontLine',
    'turn',
    'untilStartOfNextTurn',
    'untilEndOfTargetOwnersNextAttackPhase',
  ]),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type CreateStateChangeRestrictionAction = z.infer<
  typeof CreateStateChangeRestrictionActionSchema
>;

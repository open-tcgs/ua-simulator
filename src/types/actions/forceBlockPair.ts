import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

const ForceBlockPairTargetGroupSchema = z
  .object({
    count: z.number().int().positive().optional(),
    restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  })
  .strict();

export const ForceBlockPairActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('forceBlockPair'),
  target: NonCausalEffectTargetSchema.optional(),
  targetGroups: z.array(ForceBlockPairTargetGroupSchema).length(2).optional(),
  attacker: z.literal('source').optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  duration: EffectDurationSchema.optional(),
}).superRefine((action, context) => {
  const sourceAttacks = action.attacker === 'source';
  if ((sourceAttacks && action.targetGroups) || (!sourceAttacks && !action.targetGroups)) {
    context.addIssue({
      code: 'custom',
      path: ['targetGroups'],
      message: 'Choose either a source attacker or a blocker and attacker pair',
    });
  }
  if (!sourceAttacks && action.restrictions) {
    context.addIssue({
      code: 'custom',
      path: ['restrictions'],
      message: 'Paired targets use restrictions on each target group',
    });
  }
  if (sourceAttacks && action.target !== 'choice' && action.target !== 'opponentChoice') {
    context.addIssue({
      code: 'custom',
      path: ['target'],
      message: 'A source attacker requires a blocker choice',
    });
  }
  if (sourceAttacks && (action.restrictions?.maxSelection ?? 1) > 1) {
    context.addIssue({
      code: 'custom',
      path: ['restrictions', 'maxSelection'],
      message: 'Choose up to one blocker',
    });
  }
});

export type ForceBlockPairAction = z.output<typeof ForceBlockPairActionSchema>;

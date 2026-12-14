import { z } from 'zod';
import { AbilityTimingSchema } from '../abilities';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape, SavedResultTargetShape } from './base';

export const CopyBaseAbilitiesActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  ...SavedResultTargetShape,
  type: z.literal('copyBaseAbilities'),
  target: NonCausalEffectTargetSchema.optional(),
  source: z.enum(['savedResult', 'triggeringRaidBase', 'matchingCards']).optional(),
  sourceRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  activation: z.literal('chooseOne').optional(),
  abilityTimings: z.array(AbilityTimingSchema).optional(),
  timings: z.array(AbilityTimingSchema).optional(),
  duration: EffectDurationSchema.optional(),
  triggerCopiedOnPlayed: z.boolean().optional(),
}).superRefine((action, context) => {
  if ((action.source === 'matchingCards') !== (action.sourceRestrictions !== undefined)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['sourceRestrictions'],
      message: 'matchingCards requires sourceRestrictions, which is exclusive to this source',
    });
  }
  if (action.source !== 'triggeringRaidBase') {
    if (action.activation !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['activation'],
        message: 'activation requires triggeringRaidBase source',
      });
    }
    return;
  }
  if (action.activation !== 'chooseOne') {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['activation'],
      message: 'triggeringRaidBase requires chooseOne activation',
    });
  }
  const timings = action.timings ?? action.abilityTimings ?? [];
  if (timings.some((timing) => timing !== 'onPlayed' && timing !== 'onSidelined')) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['abilityTimings'],
      message: 'triggeringRaidBase supports only onPlayed or onSidelined',
    });
  }
  if (action.target !== undefined && action.target !== 'self') {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['target'],
      message: 'triggeringRaidBase must target self',
    });
  }
  for (const [key, value] of [
    ['resultKey', action.resultKey],
    ['duration', action.duration],
    ['triggerCopiedOnPlayed', action.triggerCopiedOnPlayed],
  ] as const) {
    if (value !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: `${key} is not supported for triggeringRaidBase`,
      });
    }
  }
  if (action.timings && action.abilityTimings) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['timings'],
      message: 'Use only one timing field for triggeringRaidBase',
    });
  }
});

export type CopyBaseAbilitiesAction = z.infer<typeof CopyBaseAbilitiesActionSchema>;

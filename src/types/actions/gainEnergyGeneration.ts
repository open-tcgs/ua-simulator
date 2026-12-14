import { z } from 'zod';
import { CardColorSchema } from '../card/properties';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';
import { DynamicCountSchema } from '../abilities/counts/schema';

export const GainEnergyGenerationActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('gainEnergyGeneration'),
  target: NonCausalEffectTargetSchema.optional(),
  amount: z.number(),
  fieldGrantColor: CardColorSchema.optional(),
  dynamicCount: z.lazy(() => DynamicCountSchema).optional(),
  duration: EffectDurationSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
}).superRefine((action, context) => {
  if (action.fieldGrantColor && (action.target !== 'all' || action.duration)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['fieldGrantColor'],
      message: 'fieldGrantColor is for a live field-wide energy grant',
    });
  }
});

export type GainEnergyGenerationAction = z.infer<typeof GainEnergyGenerationActionSchema>;

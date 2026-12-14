import { z } from 'zod';
import { CardColorSchema } from '../card/properties';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const GenerateEnergyFromFrontLineActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('generateEnergyFromFrontLine'),
  target: NonCausalEffectTargetSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  duration: EffectDurationSchema.optional(),
  onlyTurnPlayed: z.boolean().optional(),
  color: CardColorSchema.optional(),
});

export type GenerateEnergyFromFrontLineAction = z.infer<
  typeof GenerateEnergyFromFrontLineActionSchema
>;

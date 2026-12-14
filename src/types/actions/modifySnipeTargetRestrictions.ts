import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const ModifySnipeTargetRestrictionsActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('modifySnipeTargetRestrictions'),
  target: NonCausalEffectTargetSchema.optional(),
  targetCardIds: z.array(z.string()).optional(),
  duration: EffectDurationSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type ModifySnipeTargetRestrictionsAction = z.infer<
  typeof ModifySnipeTargetRestrictionsActionSchema
>;

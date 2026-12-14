import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape, SavedResultTargetShape } from './base';
import { TargetGroupSchema } from './targetGroups';

export const ChooseTargetActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  ...SavedResultTargetShape,
  type: z.literal('chooseTarget'),
  target: NonCausalEffectTargetSchema.optional(),
  count: z.number().optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  targetGroups: z.array(TargetGroupSchema).optional(),
  saveMode: z.enum(['replace', 'append']).optional(),
});

export type ChooseTargetAction = z.infer<typeof ChooseTargetActionSchema>;

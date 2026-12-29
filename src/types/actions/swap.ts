import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';
import { SelectionRelationSchema } from './selectionRelation';

export const SwapTargetGroupSchema = shapedObject({
  count: z.number().int().positive().optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export const SwapActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('swap'),
  target: NonCausalEffectTargetSchema,
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  targetGroups: z.array(SwapTargetGroupSchema).optional(),
  selectionRelation: SelectionRelationSchema.optional(),
});

export type SwapAction = z.infer<typeof SwapActionSchema>;
export type SwapTargetGroup = z.infer<typeof SwapTargetGroupSchema>;

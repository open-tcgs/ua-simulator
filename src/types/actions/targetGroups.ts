import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { shapedObject } from '../primitives';

export const ExactTargetGroupSchema = shapedObject({
  count: z.number().int().positive(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export const RangeTargetGroupSchema = shapedObject({
  minCount: z.number().int().nonnegative().optional(),
  maxCount: z.number().int().positive(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
}).refine((group) => group.minCount === undefined || group.maxCount >= group.minCount, {
  message: 'target group maxCount must be greater than or equal to minCount',
});

export const TargetGroupSchema = z.union([ExactTargetGroupSchema, RangeTargetGroupSchema]);

export type TargetGroup = z.infer<typeof TargetGroupSchema>;

import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import {
  CardRestrictionsSchema,
  ConditionCheckPropertySchema,
  ConditionTargetFieldSchema,
  OperatorSchema,
} from '../shared';

export const CardExistsConditionSchema = shapedObject({
  type: z.literal('cardExists'),
  targetCardName: z.string().optional(),
  targetAffinity: z.string().optional(),
  operator: OperatorSchema.optional(),
  checkProperty: ConditionCheckPropertySchema.optional(),
  value: z.union([z.string(), z.number(), z.boolean()]).optional(),
  count: z.number().optional(),
  distinctBy: z
    .union([
      shapedObject({ property: z.literal('affinities'), tokenContains: z.string().trim().min(1) }),
      shapedObject({ property: z.literal('effectiveName') }),
      shapedObject({ property: z.literal('triggerType') }),
    ])
    .optional(),
  excludeSource: z.boolean().optional(),
  isSource: z.boolean().optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  targetField: ConditionTargetFieldSchema.optional(),
}).refine(
  (condition) =>
    !condition.distinctBy ||
    (condition.count !== undefined &&
      condition.operator !== undefined &&
      condition.checkProperty === undefined &&
      condition.value === undefined &&
      condition.restrictions?.uniqueProperty === undefined),
  {
    message:
      'Distinct counting requires count and operator and cannot combine with property comparisons or uniqueProperty',
  },
);

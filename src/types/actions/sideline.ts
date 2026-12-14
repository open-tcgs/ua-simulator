import { z } from 'zod';
import { RemoveInsteadSchema, validateTargetReplacement } from './conditionalTargetEffect';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { ConditionalRestrictionsSchema } from '../rules/conditions';
import { DynamicCountSchema } from '../abilities/counts';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import {
  CanonicalActionBaseShape,
  DynamicValueSchema,
  OptionalActionFlagSchema,
  SavedResultTargetShape,
} from './base';
import { SelectionRelationSchema } from './selectionRelation';
import { TargetGroupSchema } from './targetGroups';

const SidelineFields = shapedObject({
  ...CanonicalActionBaseShape,
  ...SavedResultTargetShape,
  type: z.literal('sideline'),
  replaceIf: z.lazy(() => RemoveInsteadSchema).optional(),
  target: NonCausalEffectTargetSchema,
  requiresTargetOnEventPlay: OptionalActionFlagSchema,
  count: z.number().optional(),
  saveRaidBaseAs: z.string().trim().min(1).optional(),
  saveResultAs: z.string().optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  targetGroups: z.array(TargetGroupSchema).optional(),
  selectionRelation: SelectionRelationSchema.optional(),
  conditionalRestrictions: ConditionalRestrictionsSchema.optional(),
  dynamicCount: z.lazy(() => DynamicCountSchema).optional(),
  dynamicValue: DynamicValueSchema.optional(),
});

export const SidelineActionSchema = SidelineFields.superRefine((action, context) => {
  validateTargetReplacement(action, context);
  if (action.saveRaidBaseAs && action.saveRaidBaseAs === action.saveResultAs) {
    context.addIssue({
      code: 'custom',
      path: ['saveRaidBaseAs'],
      message: 'The Raid base requires a distinct result key',
    });
  }
  if (
    action.resultKey !== undefined &&
    action.target !== 'savedResult' &&
    action.target !== 'savedResultRemainder'
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['resultKey'],
      message: 'resultKey is only valid with a saved result target',
    });
  }
});

export type SidelineAction = z.infer<typeof SidelineActionSchema>;

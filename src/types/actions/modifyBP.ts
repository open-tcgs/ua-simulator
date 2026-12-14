import { z } from 'zod';
import { CardConditionSchema } from '../rules/conditions';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { DynamicCountSchema } from '../abilities/counts';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema, TriggeringCardActionTargetSchema } from './target';
import { shapedObject } from '../primitives';
import {
  CanonicalActionBaseShape,
  ConditionalCountSchema,
  DynamicValueSchema,
  ResultCountModeSchema,
  SavedResultTargetShape,
} from './base';

export const ModifyBPActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  ...SavedResultTargetShape,
  type: z.literal('modifyBP'),
  target: z.union([NonCausalEffectTargetSchema, TriggeringCardActionTargetSchema]).optional(),
  minSelection: z.number().int().nonnegative().optional(),
  maxSelection: z.number().int().nonnegative().optional(),
  count: z.union([z.number(), z.lazy(() => DynamicCountSchema)]).optional(),
  amount: z.number().optional(),
  resultCountMode: ResultCountModeSchema.optional(),
  duration: EffectDurationSchema.optional(),
  conditionalDuration: z
    .array(
      shapedObject({
        conditions: z.array(CardConditionSchema).min(1),
        duration: EffectDurationSchema.exclude(['permanent']),
      }),
    )
    .min(1)
    .optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  conditionalValue: z
    .array(
      shapedObject({
        conditions: z.array(CardConditionSchema).optional(),
        value: z.number(),
      }),
    )
    .optional(),
  dynamicValue: DynamicValueSchema.optional(),
  dynamicCount: z.lazy(() => DynamicCountSchema).optional(),
  conditionalCount: ConditionalCountSchema.optional(),
}).refine((action) => action.target !== 'triggeringCard' || action.isInteractive !== true, {
  message: 'A triggered BP recipient is assigned by the trigger',
  path: ['isInteractive'],
});

export type ModifyBPAction = z.infer<typeof ModifyBPActionSchema>;

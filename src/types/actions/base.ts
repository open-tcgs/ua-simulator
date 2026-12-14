import { z } from 'zod';
import { CanonicalActionTypeSchema } from './actionTypes';
import { CompletedPlayFilterSchema } from '../rules/conditions/history/savedResultCardMatch';
import { CardConditionSchema } from '../rules/conditions';
import { OperatorSchema } from '../primitives';
import { DynamicCountSchema } from '../abilities/counts';
import { shapedObject } from '../primitives';

export const ExecuteIfCountSchema = shapedObject({
  operator: OperatorSchema,
  value: z.number(),
  // The resolver always uses the running last-action result count. Older card
  // data recorded that source explicitly, so retain it as canonical metadata.
  source: z.literal('lastActionResultCount').optional(),
});

export const ConditionalCountSchema = z.array(
  shapedObject({
    conditions: z.array(CardConditionSchema).optional(),
    count: z.union([z.number(), z.literal('all'), z.lazy(() => DynamicCountSchema)]),
  }),
);

export const DynamicValueSchema = z
  .object({
    source: z.literal('lastMovedCard'),
    attribute: z.enum(['requiredEnergy', 'power', 'apCost']),
    multiplier: z.number(),
  })
  .strict();

export const ResourceValueSchema = z
  .object({
    ap: z.number().optional(),
    energy: z.number().optional(),
  })
  .strict();

export const OptionalActionFlagSchema = z.boolean().optional();

export const CanonicalActionBaseShape = {
  conditions: z.array(CardConditionSchema).optional(),
  executeIfCount: ExecuteIfCountSchema.optional(),
  isInteractive: OptionalActionFlagSchema,
  chosenTargets: z.array(z.string()).optional(),
  validTargets: z.array(z.string()).optional(),
  targetReplacementEffectId: z.string().optional(),
  targetGroup: z.string().optional(),
} satisfies z.ZodRawShape;

export const ResultCountModeSchema = z.enum(['targets', 'bpReductionToZero', 'preserve']);
export type ResultCountMode = z.infer<typeof ResultCountModeSchema>;

export const SavedResultTargetShape = {
  playEvent: CompletedPlayFilterSchema.optional(),
  resultKey: z.string().optional(),
} satisfies z.ZodRawShape;

export const BaseEffectActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: CanonicalActionTypeSchema,
});

export type BaseEffectAction = z.infer<typeof BaseEffectActionSchema>;
export type ConditionalCount = z.infer<typeof ConditionalCountSchema>[number];
export type DynamicValueSpec = z.infer<typeof DynamicValueSchema>;
export type ResourceValue = z.infer<typeof ResourceValueSchema>;

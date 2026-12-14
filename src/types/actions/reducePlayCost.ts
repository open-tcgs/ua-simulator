import { z } from 'zod';
import { DynamicCountSchema } from '../abilities/counts/schema';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape, ResourceValueSchema } from './base';

export const PlayCostReductionScopeSchema = z.enum(['play', 'raid']);
export type PlayCostReductionScope = z.infer<typeof PlayCostReductionScopeSchema>;

export const PlayCostUseLimitPerSchema = z.literal('requiredEnergy');

export function validatePlayCostLimit(
  value: {
    useLimitPer?: 'requiredEnergy';
    useLimit?: number;
    untilNextPlayOf?: unknown;
    duration?: string;
  },
  ctx: z.RefinementCtx,
) {
  if (
    value.useLimitPer &&
    (value.useLimit !== undefined ||
      value.untilNextPlayOf !== undefined ||
      (value.duration !== undefined && value.duration !== 'turn'))
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['useLimitPer'],
      message: 'A per-energy discount is turn-scoped and replaces useLimit and untilNextPlayOf',
    });
  }
}

const PlayCostReductionShape = {
  reduction: ResourceValueSchema,
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  untilNextPlayOf: z.lazy(() => CardRestrictionsSchema).optional(),
  useLimit: z.number().optional(),
  useLimitPer: PlayCostUseLimitPerSchema.optional(),
  duration: EffectDurationSchema.optional(),
  appliesTo: z.array(PlayCostReductionScopeSchema).optional(),
  playStateOverride: z.literal('active').optional(),
} satisfies z.ZodRawShape;

const validatePlayStateOverride = (
  value: {
    playStateOverride?: 'active';
    untilNextPlayOf?: unknown;
    appliesTo?: PlayCostReductionScope[];
    duration?: string;
  },
  ctx: z.RefinementCtx,
) => {
  validatePlayCostLimit(value, ctx);
  if (value.playStateOverride === undefined) return;
  if (value.untilNextPlayOf === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['untilNextPlayOf'],
      message: 'playStateOverride requires untilNextPlayOf',
    });
  }
  if (value.appliesTo?.includes('raid')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['appliesTo'],
      message: 'playStateOverride is only valid for ordinary play',
    });
  }
  if (value.duration !== undefined && value.duration !== 'turn') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['duration'],
      message: 'playStateOverride requires finite turn duration',
    });
  }
};

export const PlayCostReductionSchema =
  shapedObject(PlayCostReductionShape).superRefine(validatePlayStateOverride);

export const ReducePlayCostActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('reducePlayCost'),
  target: NonCausalEffectTargetSchema.optional(),
  dynamicEnergyMax: z.lazy(() => DynamicCountSchema).optional(),
  ...PlayCostReductionShape,
}).superRefine(validatePlayStateOverride);

export type PlayCostReduction = z.infer<typeof PlayCostReductionSchema>;
export type ReducePlayCostAction = z.infer<typeof ReducePlayCostActionSchema>;

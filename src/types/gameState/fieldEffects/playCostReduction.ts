import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { PlayCostUseLimitPerSchema, validatePlayCostLimit } from '../../actions/reducePlayCost';
const PlayCostReductionFieldEffectBaseSchema = z.object({
  type: z.literal('playCostReduction'),
  reduction: z.object({ energy: z.number().optional(), ap: z.number().optional() }),
  restrictions: CardRestrictionsSchema,
  sourceCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'permanent']),
  untilNextPlayOf: CardRestrictionsSchema.optional(),
  useLimit: z.number().optional(),
  useLimitPer: PlayCostUseLimitPerSchema.optional(),
  usedRequiredEnergy: z.array(z.number()).optional(),
  appliesTo: z.array(z.enum(['play', 'raid'])).optional(),
  playStateOverride: z.literal('active').optional(),
});

export const PlayCostReductionFieldEffectSchema =
  PlayCostReductionFieldEffectBaseSchema.superRefine((value, ctx) => {
    validatePlayCostLimit(value, ctx);
    if (value.usedRequiredEnergy !== undefined && value.useLimitPer === undefined)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['usedRequiredEnergy'],
        message: 'Usage requires a per-energy discount',
      });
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
    if (value.duration !== 'turn') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['duration'],
        message: 'playStateOverride requires finite turn duration',
      });
    }
  });
export type PlayCostReductionFieldEffect = z.infer<typeof PlayCostReductionFieldEffectSchema>;

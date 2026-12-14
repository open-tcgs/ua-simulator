import { z } from 'zod';
import { BpRangeTargetFieldSchema, UnlimitedBpRangeSchema } from '../../actions/modifyNextBpRange';
export const BpRangeModifierFieldEffectSchema = z.object({
  type: z.literal('bpRangeModifier'),
  id: z.string().optional(),
  amount: z.number(),
  targetField: BpRangeTargetFieldSchema.optional(),
  sourceCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'permanent', 'untilStartOfNextTurn']),
  useLimit: z.union([z.number(), UnlimitedBpRangeSchema]).optional(),
});
export type BpRangeModifierFieldEffect = z.infer<typeof BpRangeModifierFieldEffectSchema>;

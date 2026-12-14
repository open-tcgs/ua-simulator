import { z } from 'zod';
import { AbilityTimingSchema } from '../../abilities';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { ChooseTargetActionSchema } from '../../actions/chooseTarget';
export const ReplacementEffectFieldEffectSchema = z.object({
  type: z.literal('replacementEffect'),
  value: z.unknown().optional(),
  effectType: z.string().optional(),
  replacementEffectId: z.string().optional(),
  duration: z.enum(['turn', 'permanent', 'attack']),
  oneShot: z.boolean().optional(),
  consume: z.enum(['onReplacementUse', 'onReplacementTargetConfirmed']).optional(),
  activationMatcher: z
    .object({
      controller: z.literal('self').optional(),
      timing: AbilityTimingSchema.optional(),
      sourceRestrictions: CardRestrictionsSchema.optional(),
    })
    .optional(),
  targetReplacement: z
    .object({
      replace: ChooseTargetActionSchema,
      with: ChooseTargetActionSchema,
      replaceStrategy: z.literal('firstMatchingAction').optional(),
      branchMode: z.literal('offerOriginalAndReplacement').optional(),
    })
    .optional(),
  sourceCardId: z.string(),
  playerId: z.string(),
});
export type ReplacementEffectFieldEffect = z.infer<typeof ReplacementEffectFieldEffectSchema>;

import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { ProtectionRuleSchema } from '../../rules/protection';
import { BlockingRestrictionScopeSchema } from '../../actions/preventBlocking';
export const TargetingProtectionFieldEffectSchema = z.object({
  type: z.literal('targetingProtection'),
  scope: z.literal('playerField').optional(),
  targetRestrictions: CardRestrictionsSchema,
  protection: z.array(ProtectionRuleSchema),
  sourceCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'permanent', 'untilStartOfNextTurn']),
  blockingScope: BlockingRestrictionScopeSchema.optional(),
});
export type TargetingProtectionFieldEffect = z.infer<typeof TargetingProtectionFieldEffectSchema>;

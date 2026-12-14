import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
export const SnipeTargetRestrictionFieldEffectSchema = z.object({
  type: z.literal('snipeTargetRestriction'),
  attackerCardIds: z.array(z.string()),
  restrictions: CardRestrictionsSchema.optional(),
  sourceCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'permanent', 'untilStartOfNextTurn']),
});
export type SnipeTargetRestrictionFieldEffect = z.infer<
  typeof SnipeTargetRestrictionFieldEffectSchema
>;

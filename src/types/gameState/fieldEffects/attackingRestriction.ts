import { CombatRestrictionDurationSchema } from '../../actions/duration';
import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
export const AttackingRestrictionFieldEffectSchema = z.object({
  type: z.literal('attackingRestriction'),
  targetCardIds: z.array(z.string()).optional(),
  playerAttackLimit: z.number().int().nonnegative().optional(),
  restrictions: CardRestrictionsSchema.optional(),
  sourceCardId: z.string(),
  sourceAffinities: z.string().optional(),
  playerId: z.string(),
  duration: CombatRestrictionDurationSchema,
  targetOwner: z.string().optional(),
});
export type AttackingRestrictionFieldEffect = z.infer<typeof AttackingRestrictionFieldEffectSchema>;

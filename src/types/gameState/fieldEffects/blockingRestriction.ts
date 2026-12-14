import { CombatRestrictionDurationSchema } from '../../actions/duration';
import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { BlockingRestrictionScopeSchema } from '../../actions/preventBlocking';
export const BlockingRestrictionFieldEffectSchema = z.object({
  type: z.literal('blockingRestriction'),
  targetCardIds: z.array(z.string()).optional(),
  restrictions: CardRestrictionsSchema.optional(),
  sourceCardId: z.string(),
  sourceAffinities: z.string().optional(),
  playerId: z.string(),
  duration: CombatRestrictionDurationSchema,
  targetOwner: z.string().optional(),
  blockingScope: BlockingRestrictionScopeSchema.optional(),
  attackerRestrictions: CardRestrictionsSchema.optional(),
});
export type BlockingRestrictionFieldEffect = z.infer<typeof BlockingRestrictionFieldEffectSchema>;

import { z } from 'zod';
import { MovementRestrictionScopeSchema } from '../../actions/preventMovement';

export const MovementRestrictionFieldEffectSchema = z.object({
  type: z.literal('movementRestriction'),
  sourceZone: z.string().optional(),
  destinationZone: z.string().optional(),
  targetPlayer: z.enum(['self', 'opponent']),
  targetCardIds: z.array(z.string()).optional(),
  scope: MovementRestrictionScopeSchema.optional(),
  sourceCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'permanent', 'untilStartOfNextTurn']),
});
export type MovementRestrictionFieldEffect = z.infer<typeof MovementRestrictionFieldEffectSchema>;

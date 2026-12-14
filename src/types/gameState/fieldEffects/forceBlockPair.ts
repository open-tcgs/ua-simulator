import { z } from 'zod';
export const ForceBlockPairFieldEffectSchema = z.object({
  type: z.literal('forceBlockPair'),
  blockerCardId: z.string(),
  attackerCardId: z.string(),
  sourceCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'permanent', 'untilStartOfNextTurn']),
});
export type ForceBlockPairFieldEffect = z.infer<typeof ForceBlockPairFieldEffectSchema>;

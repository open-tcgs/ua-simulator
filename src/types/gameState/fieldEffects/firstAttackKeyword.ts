import { z } from 'zod';

export const FirstAttackKeywordFieldEffectSchema = z.object({
  type: z.literal('firstAttackKeyword'),
  duration: z.literal('turn'),
  sourceCardId: z.string(),
  playerId: z.string(),
  targetCardId: z.string(),
  keyword: z.enum(['snipe', 'impact']),
  value: z.number(),
});

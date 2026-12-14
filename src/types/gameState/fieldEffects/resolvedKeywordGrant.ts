import { z } from 'zod';
import { KeywordSchema } from '../../primitives/keywords';

export const ResolvedKeywordGrantSchema = z.object({
  type: z.literal('resolvedKeywordGrant'),
  sourceCardId: z.string(),
  sourceAbilityId: z.string().optional(),
  targetCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'untilStartOfNextTurn']),
  keyword: KeywordSchema,
  value: z.number(),
});

export type ResolvedKeywordGrant = z.infer<typeof ResolvedKeywordGrantSchema>;

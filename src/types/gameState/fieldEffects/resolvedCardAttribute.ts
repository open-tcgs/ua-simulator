import { z } from 'zod';

const recipient = {
  type: z.literal('resolvedCardAttribute'),
  targetCardId: z.string(),
  sourceAbilityId: z.string().optional(),
  playerId: z.string(),
  amount: z.number().finite(),
};

export const ResolvedCardAttributeSchema = z.discriminatedUnion('attribute', [
  z.object({
    ...recipient,
    attribute: z.literal('bp'),
    sourceCardId: z.string().optional(),
    duration: z.enum(['attack', 'turn', 'untilStartOfNextTurn']),
    clearedOnMove: z.literal(true).optional(),
  }),
  z.object({
    ...recipient,
    attribute: z.literal('energyGeneration'),
    sourceCardId: z.string(),
    duration: z.enum(['turn', 'untilStartOfNextTurn', 'permanent']),
  }),
]);

export type ResolvedCardAttribute = z.infer<typeof ResolvedCardAttributeSchema>;

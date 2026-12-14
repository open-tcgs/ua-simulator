import { z } from 'zod';

export const BpIncreasedEventSchema = z
  .object({
    type: z.literal('bpIncreased'),
    cardId: z.string(),
    playerId: z.string(),
    sourceCardId: z.string().optional(),
    sourcePlayerId: z.string(),
    amount: z.number(),
    correlationId: z.string().optional(),
  })
  .strict();

export type BpIncreasedEvent = z.infer<typeof BpIncreasedEventSchema>;

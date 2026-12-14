import { z } from 'zod';

export const BpDecreasedEventSchema = z
  .object({
    type: z.literal('bpDecreased'),
    cardId: z.string(),
    playerId: z.string(),
    sourceCardId: z.string().optional(),
    sourcePlayerId: z.string(),
    amount: z.number(),
    correlationId: z.string().optional(),
  })
  .strict();

export type BpDecreasedEvent = z.infer<typeof BpDecreasedEventSchema>;

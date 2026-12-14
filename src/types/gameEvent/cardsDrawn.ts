import { z } from 'zod';
import { AbilityTimingSchema } from '../abilities/timing';

export const CardsDrawnEventSchema = z
  .object({
    type: z.literal('cardsDrawn'),
    playerId: z.string(),
    count: z.number().int().positive(),
    reason: z.enum(['ability', 'turnStart', 'extraDraw']),
    source: z
      .object({
        cardName: z.string(),
        timing: AbilityTimingSchema.optional(),
        description: z.string().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type CardsDrawnEvent = z.infer<typeof CardsDrawnEventSchema>;

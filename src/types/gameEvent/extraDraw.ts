import { z } from 'zod';

export const ExtraDrawEventSchema = z
  .object({
    type: z.literal('extraDraw'),
    playerId: z.string(),
    paidAp: z.boolean(),
  })
  .strict();

export type ExtraDrawEvent = z.infer<typeof ExtraDrawEventSchema>;

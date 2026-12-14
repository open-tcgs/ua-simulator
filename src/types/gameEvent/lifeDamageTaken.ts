import { z } from 'zod';

export const LifeDamageTakenEventSchema = z
  .object({
    type: z.literal('lifeDamageTaken'),
    playerId: z.string(),
    count: z.number().int().positive(),
    cause: z.enum(['attack', 'impact', 'ability']),
    dealer: z.strictObject({ cardId: z.string(), playerId: z.string() }).optional(),
  })
  .strict();

export type LifeDamageTakenEvent = z.infer<typeof LifeDamageTakenEventSchema>;

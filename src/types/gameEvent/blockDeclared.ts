import { z } from 'zod';

export const BlockDeclaredEventSchema = z
  .object({
    type: z.literal('blockDeclared'),
    playerId: z.string(),
    blockerName: z.string(),
    attackerName: z.string(),
  })
  .strict();

import { z } from 'zod';

const BattlePowerSchema = z.object({
  attacker: z.number(),
  defender: z.number(),
});

export type BattlePower = z.infer<typeof BattlePowerSchema>;

export const BattleResolvedEventSchema = z
  .object({
    type: z.literal('battleResolved'),
    result: z.enum(['win', 'loss', 'notBlocked']),
    attackerId: z.string(),
    blockerId: z.string().optional(),
    power: BattlePowerSchema.optional(),
    playerId: z.string(),
  })
  .strict();

export type BattleResolvedEvent = z.infer<typeof BattleResolvedEventSchema>;

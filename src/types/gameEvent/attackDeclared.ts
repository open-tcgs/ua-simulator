import { z } from 'zod';
import { CardTypeSchema } from '../card/properties';
import { FieldLineZoneSchema } from '../primitives/concepts';

const AttackDeclaredCardSnapshotSchema = z
  .object({
    cardNumber: z.string(),
    name: z.string(),
    effectiveName: z.string().optional(),
    aliases: z.array(z.string()).optional(),
    type: CardTypeSchema,
  })
  .strict();

export const AttackDeclaredEventSchema = z
  .object({
    type: z.literal('attackDeclared'),
    attackerId: z.string(),
    playerId: z.string(),
    attackerZone: FieldLineZoneSchema.optional(),
    cardSnapshot: AttackDeclaredCardSnapshotSchema,
  })
  .strict();

export type AttackDeclaredEvent = z.infer<typeof AttackDeclaredEventSchema>;

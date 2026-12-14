import { z } from 'zod';
import { ZoneChangeCauseSchema } from '../primitives';
import { CardTypeSchema } from '../card/properties';

export const SidelinedCardSnapshotSchema = z
  .object({
    cardNumber: z.string(),
    name: z.string(),
    effectiveName: z.string().optional(),
    aliases: z.array(z.string()).optional(),
    type: CardTypeSchema,
  })
  .strict();

export const SidelinedEventSchema = z
  .object({
    type: z.literal('sidelined'),
    cardId: z.string(),
    playerId: z.string(),
    from: z.string().optional(),
    cardSnapshot: SidelinedCardSnapshotSchema.optional(),
    sourceCardId: z.string().optional(),
    zoneChangeCause: ZoneChangeCauseSchema.optional(),
  })
  .strict();

export type SidelinedEvent = z.infer<typeof SidelinedEventSchema>;

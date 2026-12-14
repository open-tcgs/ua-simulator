import { z } from 'zod';
import { TurnPhaseSchema } from '../primitives';
import { ZoneChangeCauseSchema } from '../primitives';

export const CardRestedEventSchema = z
  .object({
    type: z.literal('cardRested'),
    cardId: z.string(),
    causeCardId: z.string(),
    playerId: z.string(),
    phase: TurnPhaseSchema.optional(),
    reason: z.enum(['ability', 'cost', 'battle']).optional(),
    zoneChangeCause: ZoneChangeCauseSchema.optional(),
  })
  .strict();

export type CardRestedEvent = z.infer<typeof CardRestedEventSchema>;

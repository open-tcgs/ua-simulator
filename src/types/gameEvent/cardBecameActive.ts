import { z } from 'zod';
import { TurnPhaseSchema } from '../primitives';

export const CardBecameActiveEventSchema = z.strictObject({
  type: z.literal('cardBecameActive'),
  cardId: z.string(),
  playerId: z.string(),
  turnPlayerId: z.string(),
  phase: TurnPhaseSchema,
  previousRestDuration: z.number().positive(),
  causeCardId: z.string().optional(),
  causePlayerId: z.string().optional(),
});

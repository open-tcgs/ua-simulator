import { z } from 'zod';
import { CardTypeSchema } from '../card';
import { TurnPhaseSchema } from '../primitives';
import { ZoneChangeCauseSchema } from '../primitives';
import { CardLabelSnapshotSchema } from './cardLabelSnapshot';

export const MovedToZoneEventSchema = z
  .object({
    type: z.literal('movedToZone'),
    cardId: z.string(),
    from: z.string(),
    to: z.string(),
    privateWindowHandEntry: z.literal(true).optional(),
    playerId: z.string(),
    turnPlayerId: z.string().optional(),
    cardType: CardTypeSchema.optional(),
    phase: TurnPhaseSchema,
    zoneChangeCause: ZoneChangeCauseSchema.optional(),
    currentBpBeforeMove: z.number().optional(),
    currentRequiredEnergyBeforeMove: z.number().optional(),
    fromHost: CardLabelSnapshotSchema.optional(),
    toHost: CardLabelSnapshotSchema.optional(),
  })
  .strict();

export type MovedToZoneEvent = z.infer<typeof MovedToZoneEventSchema>;

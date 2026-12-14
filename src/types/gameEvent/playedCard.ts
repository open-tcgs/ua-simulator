import { z } from 'zod';
import { CardTypeSchema } from '../card';
import { ZoneChangeCauseSchema } from '../primitives';
import { TurnPhaseSchema } from '../primitives';

const PlayedCardSnapshotSchema = z
  .object({
    cardNumber: z.string(),
    name: z.string(),
    effectiveName: z.string().optional(),
    aliases: z.array(z.string()).optional(),
    type: CardTypeSchema,
    affinities: z.string().optional(),
  })
  .strict();

const HandUseSchema = z.union([
  z.literal(false),
  z.strictObject({
    name: z.string(),
    aliases: z.array(z.string()).optional(),
    requiredEnergy: z.number(),
  }),
]);

export const PlayedCardEventSchema = z
  .object({
    type: z.literal('playedCard'),
    cardId: z.string(),
    zone: z.string(),
    playerId: z.string(),
    cardType: CardTypeSchema,
    // Original source zone before any staging or placement step.
    originalSourceZone: z.string().optional(),
    /** Phase captured when the play/Raid completed, before later responses move it. */
    phase: TurnPhaseSchema.optional(),
    // Additional types granted by continuous effects when this card was played.
    // The printed cardType remains authoritative for its normal play pipeline.
    playedAsTypes: z.array(CardTypeSchema).optional(),
    isRaid: z.boolean().optional(),
    provenance: ZoneChangeCauseSchema.optional(),
    cardSnapshot: PlayedCardSnapshotSchema.optional(),
    apCostPaid: z.number().optional(),
    handUse: HandUseSchema.optional(),
  })
  .strict();

export type PlayedCardEvent = z.infer<typeof PlayedCardEventSchema>;

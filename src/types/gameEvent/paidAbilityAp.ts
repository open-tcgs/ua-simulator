import { z } from 'zod';
import { AbilityTimingSchema } from '../abilities';
import { ApPaymentSourceSchema, TurnPhaseSchema } from '../primitives';

export const PaidAbilityApEventSchema = z
  .object({
    type: z.literal('paidAbilityAp'),
    cardId: z.string(),
    playerId: z.string(),
    amount: z.number(),
    phase: TurnPhaseSchema,
    paymentSource: ApPaymentSourceSchema,
    timing: AbilityTimingSchema.optional(),
  })
  .strict();

export type PaidAbilityApEvent = z.infer<typeof PaidAbilityApEventSchema>;

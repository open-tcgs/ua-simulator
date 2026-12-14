import { z } from 'zod';
import { RequiredEnergyProfileSchema } from '../../card/requiredEnergyProfile';

export const PendingHandToSidelineEnergyDecisionSchema = z
  .object({
    cardId: z.string(),
    actionIndex: z.number().int().nonnegative(),
    playerId: z.string(),
    alternate: RequiredEnergyProfileSchema,
  })
  .strict();

export type PendingHandToSidelineEnergyDecision = z.infer<
  typeof PendingHandToSidelineEnergyDecisionSchema
>;

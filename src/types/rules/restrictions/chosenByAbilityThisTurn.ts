import z from 'zod';
import { CardRestrictionsSchema } from './schema';

export const chosenByAbilityThisTurnRestrictionShape = {
  chosenByAbilityThisTurn: z
    .object({
      expected: z.boolean().optional(),
      sourceRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
      sourceAbilityId: z.string().min(1).optional(),
    })
    .strict()
    .optional(),
};

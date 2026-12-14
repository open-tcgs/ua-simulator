import { z, CardVisibilitySchema } from './shared';

export const cardsUnderCountRestrictionShape = {
  cardsUnderCount: z
    .object({
      operator: z.enum(['>', '>=', '==', '!=', '<', '<=']),
      value: z.number(),
      visibility: CardVisibilitySchema.optional(),
    })
    .optional(),
};

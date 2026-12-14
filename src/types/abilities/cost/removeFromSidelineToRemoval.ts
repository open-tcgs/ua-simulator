import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';

export const RemoveFromSidelineToRemovalCostShape = {
  removeFromSidelineToRemoval: z
    .union([
      z.boolean(),
      z
        .object({
          count: z.number().int().positive().optional(),
          restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
        })
        .strict(),
    ])
    .optional(),
};

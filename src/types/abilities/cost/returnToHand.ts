import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';

export const ReturnToHandCostShape = {
  returnToHand: z
    .object({
      restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
      fallbackSelf: z.boolean().optional(),
    })
    .optional(),
};

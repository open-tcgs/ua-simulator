import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';

export const SidelineTargetCostShape = {
  sidelineTarget: z
    .object({
      count: z.number().int().positive().optional(),
      restrictions: z.lazy(() => CardRestrictionsSchema),
    })
    .strict()
    .optional(),
};

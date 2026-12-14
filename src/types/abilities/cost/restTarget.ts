import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';

export const RestTargetCostShape = {
  restTarget: z
    .object({
      restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
      targetGroups: z
        .array(
          z.object({
            label: z.string().optional(),
            count: z.number().int().positive().optional(),
            restrictions: z.lazy(() => CardRestrictionsSchema),
          }),
        )
        .optional(),
    })
    .optional(),
};

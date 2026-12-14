import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';

export const CombatRestrictionSchema = z
  .object({
    unblockableBy: z.lazy(() => CardRestrictionsSchema),
  })
  .strict();

export type CombatRestriction = z.infer<typeof CombatRestrictionSchema>;

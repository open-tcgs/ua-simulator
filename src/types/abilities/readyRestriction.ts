import { z } from 'zod';

export const ReadyRestrictionSchema = z
  .object({ fromState: z.literal('resting'), toState: z.literal('active') })
  .strict();
export type ReadyRestriction = z.infer<typeof ReadyRestrictionSchema>;

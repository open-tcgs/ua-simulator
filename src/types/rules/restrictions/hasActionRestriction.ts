import { z } from 'zod';

export const ActionRestrictionSchema = z.strictObject({
  kinds: z.array(z.enum(['attack', 'block'])).min(1),
  sourceRestrictions: z.strictObject({ affinity: z.string().trim().min(1) }).optional(),
});

export type ActionRestriction = z.infer<typeof ActionRestrictionSchema>;

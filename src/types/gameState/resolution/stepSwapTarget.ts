import { z } from 'zod';

export const StepSwapTargetSchema = z.object({
  kind: z.literal('swap'),
  cardId: z.string(),
});

export type StepSwapTarget = z.infer<typeof StepSwapTargetSchema>;

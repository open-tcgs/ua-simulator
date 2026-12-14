import { z } from 'zod';

export const SelectionStatSumMinSchema = z
  .object({
    stat: z.enum(['currentBp', 'printedRequiredEnergy']),
    value: z.number().nonnegative(),
  })
  .strict();
export type SelectionStatSumMin = z.infer<typeof SelectionStatSumMinSchema>;

export const selectionStatSumMinRestrictionShape = {
  selectionStatSumMin: SelectionStatSumMinSchema.optional(),
};

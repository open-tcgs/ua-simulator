import { z } from 'zod';

export function createSelectionStatSumMaxSchema() {
  return z.strictObject({
    stat: z.literal('currentBp'),
    value: z.number().finite().nonnegative(),
  });
}

export type SelectionStatSumMax = z.infer<ReturnType<typeof createSelectionStatSumMaxSchema>>;

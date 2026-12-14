import { z } from 'zod';

export const SelectionRelationSchema = z
  .object({
    type: z.literal('sharedAttribute'),
    attribute: z.literal('currentBp'),
  })
  .strict();

export type SelectionRelation = z.infer<typeof SelectionRelationSchema>;

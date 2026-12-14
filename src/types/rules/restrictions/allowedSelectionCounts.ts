import z from 'zod';

export const allowedSelectionCountsRestrictionShape = {
  allowedSelectionCounts: z.array(z.number()).optional(),
};

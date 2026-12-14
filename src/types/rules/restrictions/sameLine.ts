import z from 'zod';

export const sameLineRestrictionShape = {
  sameLine: z.boolean().optional(),
  sameLineAsSavedResult: z.string().trim().min(1).optional(),
};

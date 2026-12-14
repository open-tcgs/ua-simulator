import z from 'zod';

export const savedResultKeyRestrictionShape = {
  savedResultKey: z.string().optional(),
  excludeSavedResultKey: z.string().trim().min(1).optional(),
};

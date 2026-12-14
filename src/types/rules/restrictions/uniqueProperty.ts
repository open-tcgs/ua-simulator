import z from 'zod';

export const uniquePropertyRestrictionShape = {
  uniqueProperty: z.string().optional(),
};

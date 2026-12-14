import z from 'zod';

export const notNamedOnFieldRestrictionShape = {
  notNamedOnField: z.boolean().optional(),
};

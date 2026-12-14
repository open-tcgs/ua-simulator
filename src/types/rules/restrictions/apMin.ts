import z from 'zod';

export const apMinRestrictionShape = {
  apMin: z.number().optional(),
};

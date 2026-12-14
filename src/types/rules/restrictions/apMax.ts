import z from 'zod';

export const apMaxRestrictionShape = {
  apMax: z.number().optional(),
};

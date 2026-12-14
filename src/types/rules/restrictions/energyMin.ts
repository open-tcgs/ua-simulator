import z from 'zod';

export const energyMinRestrictionShape = {
  energyMin: z.number().optional(),
};

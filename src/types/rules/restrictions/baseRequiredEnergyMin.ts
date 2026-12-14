import z from 'zod';

export const baseRequiredEnergyMinRestrictionShape = {
  baseRequiredEnergyMin: z.number().nonnegative().optional(),
};

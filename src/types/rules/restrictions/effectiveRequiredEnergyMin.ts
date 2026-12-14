import z from 'zod';

export const effectiveRequiredEnergyMinRestrictionShape = {
  effectiveRequiredEnergyMin: z.number().optional(),
};

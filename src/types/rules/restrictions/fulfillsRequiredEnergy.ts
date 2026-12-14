import z from 'zod';

export const fulfillsRequiredEnergyRestrictionShape = {
  fulfillsRequiredEnergy: z.boolean().optional(),
};

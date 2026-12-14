import z from 'zod';

export const baseRequiredEnergyMaxRestrictionShape = {
  baseRequiredEnergyMax: z.number().nonnegative().optional(),
};

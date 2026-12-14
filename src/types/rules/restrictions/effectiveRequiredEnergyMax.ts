import z from 'zod';

export const effectiveRequiredEnergyMaxRestrictionShape = {
  effectiveRequiredEnergyMax: z.number().optional(),
};

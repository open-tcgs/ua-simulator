import z from 'zod';

export const matchesSavedScalarRequiredEnergyRestrictionShape = {
  matchesSavedScalarRequiredEnergy: z
    .object({
      resultKey: z.string().min(1),
    })
    .strict()
    .optional(),
};

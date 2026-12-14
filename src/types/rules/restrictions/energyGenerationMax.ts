import z from 'zod';

export const energyGenerationMaxRestrictionShape = {
  energyGenerationMax: z.number().optional(),
  effectiveEnergyGenerationMax: z.number().optional(),
  baseEnergyGenerationMax: z.number().nonnegative().optional(),
};

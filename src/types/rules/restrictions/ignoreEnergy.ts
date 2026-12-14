import z from 'zod';

export const ignoreEnergyRestrictionShape = {
  ignoreEnergy: z.boolean().optional(),
};

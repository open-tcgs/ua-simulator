import z from 'zod';

export const selectionRequiredEnergyMinRestrictionShape = {
  selectionRequiredEnergyMin: z.number().nonnegative().optional(),
};

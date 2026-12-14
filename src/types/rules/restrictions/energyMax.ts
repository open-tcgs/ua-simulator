import z from 'zod';

export const energyMaxRestrictionShape = {
  energyMax: z.number().optional(),
};

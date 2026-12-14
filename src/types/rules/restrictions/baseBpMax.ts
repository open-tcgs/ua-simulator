import z from 'zod';

export const baseBpMaxRestrictionShape = {
  baseBpMax: z.number().optional(),
};

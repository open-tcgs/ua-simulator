import z from 'zod';

export const baseBpMinRestrictionShape = {
  baseBpMin: z.number().optional(),
};

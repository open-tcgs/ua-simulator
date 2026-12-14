import z from 'zod';

export const bpMinRestrictionShape = {
  bpMin: z.number().optional(),
};

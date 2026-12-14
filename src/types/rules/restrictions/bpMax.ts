import z from 'zod';

export const bpMaxRestrictionShape = {
  bpMax: z.number().optional(),
};

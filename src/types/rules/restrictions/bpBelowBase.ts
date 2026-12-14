import z from 'zod';

export const bpBelowBaseRestrictionShape = {
  bpBelowBase: z.boolean().optional(),
};

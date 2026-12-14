import z from 'zod';

export const isRaidedRestrictionShape = {
  isRaided: z.boolean().optional(),
};

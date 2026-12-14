import z from 'zod';

export const excludeRaidRestrictionShape = {
  excludeRaid: z.boolean().optional(),
};

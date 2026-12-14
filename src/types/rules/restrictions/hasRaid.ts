import z from 'zod';

export const hasRaidRestrictionShape = {
  hasRaid: z.boolean().optional(),
};

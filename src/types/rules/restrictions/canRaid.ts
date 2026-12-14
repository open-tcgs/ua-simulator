import z from 'zod';

export const canRaidRestrictionShape = {
  canRaid: z.boolean().optional(),
};

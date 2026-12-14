import z from 'zod';

export const matchesRaidSourceRestrictionShape = {
  matchesRaidSource: z.boolean().optional(),
};

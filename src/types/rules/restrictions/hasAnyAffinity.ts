import z from 'zod';

export const hasAnyAffinityRestrictionShape = {
  hasAnyAffinity: z.boolean().optional(),
};

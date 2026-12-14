import z from 'zod';

export const notAffinityRestrictionShape = {
  notAffinity: z.string().optional(),
};

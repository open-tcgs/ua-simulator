import z from 'zod';

export const affinityRestrictionShape = {
  affinity: z.string().optional(),
  affinityOtherThan: z.string().trim().min(1).optional(),
};

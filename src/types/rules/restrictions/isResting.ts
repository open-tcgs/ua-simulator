import z from 'zod';

export const isRestingRestrictionShape = {
  isResting: z.boolean().optional(),
};

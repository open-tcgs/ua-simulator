import z from 'zod';

export const frozenRestrictionShape = {
  frozen: z.boolean().optional(),
};

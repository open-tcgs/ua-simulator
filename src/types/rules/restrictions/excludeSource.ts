import z from 'zod';

export const excludeSourceRestrictionShape = {
  excludeSource: z.boolean().optional(),
};

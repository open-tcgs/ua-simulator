import z from 'zod';

export const isSourceRestrictionShape = {
  isSource: z.boolean().optional(),
};

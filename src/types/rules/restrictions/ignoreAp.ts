import z from 'zod';

export const ignoreApRestrictionShape = {
  ignoreAp: z.boolean().optional(),
};

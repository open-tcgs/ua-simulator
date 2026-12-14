import z from 'zod';

export const targetFieldRestrictionShape = {
  targetField: z.enum(['self', 'opponent', 'any']).optional(),
};

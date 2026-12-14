import z from 'zod';

export const currentAttackerRestrictionShape = {
  currentAttacker: z.boolean().optional(),
};

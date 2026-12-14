import z from 'zod';

export const minSelectionRestrictionShape = {
  minSelection: z.number().optional(),
};

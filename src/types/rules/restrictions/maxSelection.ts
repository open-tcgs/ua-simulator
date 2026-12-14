import z from 'zod';

export const maxSelectionRestrictionShape = {
  maxSelection: z.number().optional(),
};

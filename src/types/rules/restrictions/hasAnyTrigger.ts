import z from 'zod';

export const hasAnyTriggerRestrictionShape = {
  hasAnyTrigger: z.boolean().optional(),
};

import z from 'zod';

export const hasAttackedThisTurnRestrictionShape = {
  hasAttackedThisTurn: z.boolean().optional(),
};

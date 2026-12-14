import z from 'zod';

export const cardNumberRestrictionShape = {
  cardNumber: z.union([z.string(), z.array(z.string())]).optional(),
};

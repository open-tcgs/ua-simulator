import z from 'zod';

export const cardIdRestrictionShape = {
  cardId: z.union([z.string(), z.array(z.string())]).optional(),
};

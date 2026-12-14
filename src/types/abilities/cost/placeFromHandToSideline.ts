import { z } from 'zod';

export const PlaceFromHandToSidelineCostShape = {
  placeFromHandToSideline: z.boolean().optional(),
};

import { z } from 'zod';

export const RestingCostShape = {
  resting: z.boolean().optional(),
};

import { z } from 'zod';

export const SidelineSelfCostShape = {
  sidelineSelf: z.boolean().optional(),
};

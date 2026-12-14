import { z } from 'zod';
import { DynamicCountSchema } from '../counts';

export const DynamicSidelineCountCostShape = {
  dynamicSidelineCount: z.lazy(() => DynamicCountSchema).optional(),
};

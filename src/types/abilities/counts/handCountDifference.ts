import { z } from 'zod';
import { DynamicCountBaseShape } from './base';

export const HandCountDifferenceSchema = z.object({
  ...DynamicCountBaseShape,
  source: z.literal('handCountDifference'),
  from: z.enum(['self', 'opponent']).optional(),
  to: z.enum(['self', 'opponent']).optional(),
});

export type HandCountDifference = z.infer<typeof HandCountDifferenceSchema>;

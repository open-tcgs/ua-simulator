import { z } from 'zod';
import { DynamicCountBaseShape } from './base';

export const SavedResultKeywordValueSchema = z.strictObject({
  ...DynamicCountBaseShape,
  source: z.literal('savedResultKeywordValue'),
  resultKey: z.string().trim().min(1),
  keyword: z.enum(['damage+', 'impact+']),
});

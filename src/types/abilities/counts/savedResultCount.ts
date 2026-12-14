import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions/schema';
import { DynamicCountBaseShape } from './base';

export const SavedResultCountSchema = z.strictObject({
  ...DynamicCountBaseShape,
  source: z.literal('savedResultCount'),
  resultKey: z.string().trim().min(1),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

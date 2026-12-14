import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { DynamicCountBaseShape } from './base';

export const HandCountSchema = z.object({
  ...DynamicCountBaseShape,
  source: z.literal('handCount'),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type HandCount = z.infer<typeof HandCountSchema>;

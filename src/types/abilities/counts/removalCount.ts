import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { DynamicCountBaseShape } from './base';

export const RemovalCountSchema = z.object({
  ...DynamicCountBaseShape,
  source: z.literal('removalCount'),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type RemovalCount = z.infer<typeof RemovalCountSchema>;

import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { DynamicCountBaseShape } from './base';

export const FieldCountSchema = z.object({
  ...DynamicCountBaseShape,
  source: z.literal('fieldCount'),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type FieldCount = z.infer<typeof FieldCountSchema>;

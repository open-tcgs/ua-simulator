import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { DynamicCountBaseShape } from './base';

export const SidelineCountSchema = z.object({
  ...DynamicCountBaseShape,
  source: z.literal('sidelineCount'),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type SidelineCount = z.infer<typeof SidelineCountSchema>;

import { z } from 'zod';
import { DynamicCountBaseShape } from './base';

export const LastActionResultCountSchema = z.object({
  ...DynamicCountBaseShape,
  source: z.literal('lastActionResultCount'),
});

export type LastActionResultCount = z.infer<typeof LastActionResultCountSchema>;

import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { DynamicCountBaseShape } from './base';

export const HistoryCheckSchema = z.object({
  ...DynamicCountBaseShape,
  source: z.literal('historyCheck'),
  historyType: z.string().optional(),
  historyPlayer: z.enum(['self', 'opponent', 'any']).optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type HistoryCheck = z.infer<typeof HistoryCheckSchema>;

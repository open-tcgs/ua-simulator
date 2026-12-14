import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { DynamicCountBaseShape } from './base';

export const HighestFieldBpSchema = z.object({
  ...DynamicCountBaseShape,
  source: z.literal('highestFieldBp'),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type HighestFieldBp = z.infer<typeof HighestFieldBpSchema>;

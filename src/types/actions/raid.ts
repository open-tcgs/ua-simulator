import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const RaidActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('raid'),
  target: z.literal('choice').optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type RaidAction = z.infer<typeof RaidActionSchema>;

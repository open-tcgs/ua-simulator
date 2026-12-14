import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const DealDamageActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('dealDamage'),
  target: z.literal('self').optional(),
  count: z.number().int().positive().optional(),
});

export type DealDamageAction = z.infer<typeof DealDamageActionSchema>;

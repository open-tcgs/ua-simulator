import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const RestandApActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('restandAp'),
  count: z.number().optional(),
  selectionMin: z.number().optional(),
  selectionMax: z.number().optional(),
});

export type RestandApAction = z.infer<typeof RestandApActionSchema>;

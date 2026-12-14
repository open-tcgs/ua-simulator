import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const PlayEntryStateShape = {
  affinity: z.string().trim().min(1),
  state: z.literal('active'),
  uses: z.union([z.literal(1), z.literal('all')]),
  duration: z.literal('turn'),
} satisfies z.ZodRawShape;

export const SetPlayEntryStateActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('setPlayEntryState'),
  ...PlayEntryStateShape,
});
export type SetPlayEntryStateAction = z.infer<typeof SetPlayEntryStateActionSchema>;

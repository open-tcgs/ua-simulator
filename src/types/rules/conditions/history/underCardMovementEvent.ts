import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const UnderCardMovementEventConditionSchema = shapedObject({
  type: z.literal('underCardMovementEvent'),
  to: z.enum(['hand', 'sidelined']),
  previousVisibility: z.literal('private'),
  excludeHostName: z.string().optional(),
});

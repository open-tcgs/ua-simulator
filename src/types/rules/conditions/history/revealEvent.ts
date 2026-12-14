import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const RevealEventConditionSchema = shapedObject({
  type: z.literal('revealEvent'),
  from: z.enum(['hand', 'deck']).optional(),
  sourceOwner: z.enum(['self', 'opponent', 'any']).optional(),
});

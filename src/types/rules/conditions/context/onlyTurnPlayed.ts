import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const OnlyTurnPlayedConditionSchema = shapedObject({
  type: z.literal('onlyTurnPlayed'),
  value: z.boolean().optional(),
});

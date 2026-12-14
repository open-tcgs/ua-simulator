import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const DuringOpponentsTurnConditionSchema = shapedObject({
  type: z.literal('duringOpponentsTurn'),
});

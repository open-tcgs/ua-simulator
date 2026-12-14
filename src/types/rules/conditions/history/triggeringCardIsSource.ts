import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const TriggeringCardIsSourceConditionSchema = shapedObject({
  type: z.literal('triggeringCardIsSource'),
});

import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { HandCountConditionShape } from '../shared';

export const HandCountConditionSchema = shapedObject({
  type: z.literal('handCount'),
  ...HandCountConditionShape,
  offset: z.number().int().optional(),
});

import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const AttackResultConditionSchema = shapedObject({
  type: z.literal('attackResult'),
  value: z.union([z.string(), z.number(), z.boolean()]).optional(),
});

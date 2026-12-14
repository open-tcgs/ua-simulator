import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const BattleResultConditionSchema = shapedObject({
  type: z.literal('battleResult'),
  value: z.union([z.string(), z.number(), z.boolean()]).optional(),
});

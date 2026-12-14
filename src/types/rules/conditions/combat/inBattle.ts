import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const InBattleConditionSchema = shapedObject({
  type: z.literal('inBattle'),
});

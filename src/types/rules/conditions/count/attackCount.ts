import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { CountThresholdConditionShape } from '../shared';

export const AttackCountConditionSchema = shapedObject({
  type: z.literal('attackCount'),
  ...CountThresholdConditionShape,
});

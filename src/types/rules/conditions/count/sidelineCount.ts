import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { CountThresholdConditionShape } from '../shared';

export const SidelineCountConditionSchema = shapedObject({
  type: z.literal('sidelineCount'),
  ...CountThresholdConditionShape,
});

import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { CountThresholdConditionShape } from '../shared';

export const LifeCountConditionSchema = shapedObject({
  type: z.literal('lifeCount'),
  ...CountThresholdConditionShape,
});

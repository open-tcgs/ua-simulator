import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { CountThresholdConditionShape } from '../shared';

export const RemovalCountConditionSchema = shapedObject({
  type: z.literal('removalCount'),
  ...CountThresholdConditionShape,
  distinctBy: z.literal('name').optional(),
});

import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const createAnyOfConditionSchema = <TCondition extends z.ZodType>(
  conditionSchema: TCondition,
) =>
  shapedObject({
    type: z.literal('anyOf'),
    conditions: z.array(conditionSchema),
  });

import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const AttackWasBlockedConditionSchema = shapedObject({
  type: z.literal('attackWasBlocked'),
});

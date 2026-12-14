import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import {
  CardRestrictionsSchema,
  ConditionTargetFieldSchema,
  TurnPhaseSchema,
  ZonesSchema,
} from '../shared';

export const LineMovementEventConditionSchema = shapedObject({
  type: z.literal('lineMovementEvent'),
  targetField: ConditionTargetFieldSchema.optional(),
  from: ZonesSchema.optional(),
  to: ZonesSchema.optional(),
  phase: TurnPhaseSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

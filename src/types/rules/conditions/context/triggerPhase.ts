import { z } from 'zod';
import { shapedObject, TurnPhaseSchema } from '../../../primitives';

export const TriggerPhaseConditionSchema = shapedObject({
  type: z.literal('triggerPhase'),
  value: TurnPhaseSchema,
});

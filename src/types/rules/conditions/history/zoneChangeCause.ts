import { z } from 'zod';
import { shapedObject, ZoneChangeCauseMatchSchema } from '../../../primitives';

export const ZoneChangeCauseConditionSchema = shapedObject({
  type: z.literal('zoneChangeCause'),
  value: ZoneChangeCauseMatchSchema,
});

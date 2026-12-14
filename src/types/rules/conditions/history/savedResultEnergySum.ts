import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { OperatorSchema } from '../shared';

export const SavedResultEnergySumConditionSchema = shapedObject({
  type: z.literal('savedResultEnergySum'),
  resultKey: z.string().min(1),
  effectiveFromRevealedLookId: z.string().trim().min(1).optional(),
  operator: OperatorSchema,
  value: z.number().nonnegative(),
});

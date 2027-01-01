import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { OperatorSchema } from '../shared';

export const RevealedEnergyComparisonConditionSchema = shapedObject({
  type: z.literal('revealedEnergyComparison'),
  lookId: z.string().trim().min(1),
  otherLookId: z.string().trim().min(1),
  operator: OperatorSchema,
});

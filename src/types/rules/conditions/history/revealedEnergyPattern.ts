import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const RevealedEnergyPatternConditionSchema = shapedObject({
  type: z.literal('revealedEnergyPattern'),
  lookId: z.string().trim().min(1),
  count: z.number().int().min(2),
  patterns: z.array(z.enum(['allEqual', 'consecutive'])).min(1),
});

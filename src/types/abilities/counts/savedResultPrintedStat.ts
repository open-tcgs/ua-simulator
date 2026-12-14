import { z } from 'zod';
import { DynamicCountBaseShape } from './base';

export const SavedResultPrintedStatSchema = z.strictObject({
  ...DynamicCountBaseShape,
  source: z.literal('savedResultPrintedStat'),
  resultKey: z.string().trim().min(1),
  stat: z.enum(['requiredEnergy', 'basePower', 'apCost', 'energyGeneration']),
});

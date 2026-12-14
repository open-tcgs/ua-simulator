import { z } from 'zod';
import { DynamicCountBaseShape } from './base';

export const ApCountSchema = z.strictObject({
  ...DynamicCountBaseShape,
  source: z.literal('apCount'),
  state: z.literal('active'),
});

import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { DynamicCountBaseShape } from './base';

export const EnergyCountSchema = z.object({
  ...DynamicCountBaseShape,
  source: z.literal('energyCount'),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type EnergyCount = z.infer<typeof EnergyCountSchema>;

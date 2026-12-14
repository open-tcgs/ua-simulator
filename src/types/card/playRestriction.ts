import { AbilityCostSchema } from '../abilities/cost';
import { CardConditionSchema } from '../rules/conditions';
import { z } from 'zod';

export const PlayRestrictionSchema = z.object({
  zone: z.enum(['frontLine', 'energyLine', 'any']),
  source: z.enum(['normal', 'normalOnly', 'raid']).optional(),
  appliesToEffectMovement: z.literal(true).optional(),
  conditions: z.array(z.lazy(() => CardConditionSchema)).optional(),
  cost: z.lazy(() => AbilityCostSchema).optional(),
  playState: z.enum(['active', 'resting']).optional(),
});
export type PlayRestriction = z.infer<typeof PlayRestrictionSchema>;

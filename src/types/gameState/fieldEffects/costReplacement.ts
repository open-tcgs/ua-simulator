import { z } from 'zod';
import { AbilityTimingSchema } from '../../abilities';
import { AbilityCostSchema } from '../../abilities/cost';
import { CardRestrictionsSchema } from '../../rules/restrictions';

export const CostReplacementFieldEffectSchema = z
  .object({
    type: z.literal('costReplacement'),
    targetCardId: z.string().optional(),
    id: z.string().min(1).optional(),
    timing: AbilityTimingSchema,
    replace: AbilityCostSchema,
    with: AbilityCostSchema,
    optional: z.boolean().optional(),
    restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    sourceCardId: z.string(),
    playerId: z.string(),
    duration: z.literal('turn'),
  })
  .refine((effect) => !!effect.id !== !!effect.targetCardId, {
    message: 'Bind a cost replacement to one card or a pending activation waiver.',
  });

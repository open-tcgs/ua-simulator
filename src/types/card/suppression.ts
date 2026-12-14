import { z } from 'zod';
import { AbilityTimingSchema } from '../abilities';

export const AbilitySuppressionEffectSchema = z
  .object({
    duration: z.enum([
      'turn',
      'untilStartOfNextTurn',
      'untilEndOfTargetOwnersNextAttackPhase',
      'whileSourceOnField',
      'permanent',
    ]),
    scope: z.enum(['all', 'base']).optional(),
    suppressedTimings: z.array(AbilityTimingSchema).optional(),
    sourceCardId: z.string().optional(),
    playerId: z.string().optional(),
    targetOwner: z.string().optional(),
  })
  .strict();

export type AbilitySuppressionEffect = z.infer<typeof AbilitySuppressionEffectSchema>;

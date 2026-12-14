import { z } from 'zod';
import { AbilityTimingSchema } from '../../abilities';
import { CardAbilitySchema } from '../../actions';
import type { CardInstanceList } from '../../card';
export const DelayedAbilityFieldEffectSchema = z.object({
  type: z.literal('delayedAbility'),
  timing: AbilityTimingSchema,
  abilityId: z.string(),
  ability: CardAbilitySchema,
  sourceCard: z.custom<CardInstanceList[number]>(),
  sourceCardId: z.string(),
  playerId: z.string(),
  triggerPlayerId: z.string().optional(),
  carriedActionResults: z.record(z.string(), z.array(z.string())).optional(),
  duration: z.enum(['turn', 'untilStartOfNextTurn']),
});
export type DelayedAbilityFieldEffect = z.infer<typeof DelayedAbilityFieldEffectSchema>;

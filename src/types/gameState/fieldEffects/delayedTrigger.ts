import { z } from 'zod';
import { AbilityTimingSchema } from '../../abilities';
import { CardAbilitySchema } from '../../actions';
import { CardRestrictionsSchema } from '../../rules/restrictions';
export const DelayedTriggerFieldEffectSchema = z.object({
  type: z.literal('delayedTrigger'),
  timing: AbilityTimingSchema,
  triggerEvent: z.literal('completedRaid').optional(),
  choiceBindingId: z.string().optional(),
  chosenTargetIds: z.array(z.string()).optional(),
  triggerRestrictions: CardRestrictionsSchema.optional(),
  ability: CardAbilitySchema,
  observerId: z.string(),
  sourceCardId: z.string(),
  playerId: z.string(),
  duration: z.enum(['turn', 'permanent', 'untilStartOfNextTurn']),
  useLimit: z.number().optional(),
  repeatUntilExpiry: z.literal(true).optional(),
  createdCorrelationId: z.string().optional(),
  oncePerTurn: z.boolean().optional(),
  continuousSourceAbilityId: z.string().optional(),
});
export type DelayedTriggerFieldEffect = z.infer<typeof DelayedTriggerFieldEffectSchema>;

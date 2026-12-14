import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { AbilityTimingSchema } from '../abilities';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

// Phase transitions do not supply the card identity required by the delayed
// observer. activateMain remains supported: its public move supplies sourceCardId.
export const DelayedCardEventTimingSchema = AbilityTimingSchema.extract([
  'onPlayed',
  'onSidelined',
  'onAttack',
  'onAttackBlocked',
  'onAttackUnblocked',
  'onAttackWin',
  'onAttackEnd',
  'whenBlocking',
  'activateMain',
  'onChosenByAbility',
  'onTrigger',
  'onRevealed',
  'onUnderCardAddedToHand',
  'onLeavesField',
  'onRaidedTopReturnedToHand',
  'onResting',
  'onLineMoved',
  'bpIncreased',
  'bpDecreased',
  'whenRaidedOn',
]);

export function createDelayedTriggerActionSchema<TCardAbilitySchema extends z.ZodType>(
  CardAbilitySchema: TCardAbilitySchema,
) {
  return shapedObject({
    ...CanonicalActionBaseShape,
    type: z.literal('delayedTrigger'),
    delayedAbility: CardAbilitySchema,
    abilityTiming: DelayedCardEventTimingSchema.optional(),
    abilityId: z
      .string()
      .refine((id) => id.trim().length > 0, 'abilityId must not be blank')
      .optional(),
    triggerEvent: z.literal('completedRaid').optional(),
    triggerRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    duration: z.enum(['turn', 'permanent', 'untilStartOfNextTurn']).optional(),
    useLimit: z.number().int().positive().optional(),
    repeatUntilExpiry: z.literal(true).optional(),
    oncePerTurn: z.boolean().optional(),
  }).superRefine((action: unknown, context) => {
    if (!action || typeof action !== 'object' || !('delayedAbility' in action)) return;
    const ability = action.delayedAbility;
    const abilityTiming = 'abilityTiming' in action ? action.abilityTiming : undefined;
    const timing =
      abilityTiming ??
      (ability && typeof ability === 'object' && 'timing' in ability ? ability.timing : undefined);
    if (
      'repeatUntilExpiry' in action &&
      action.repeatUntilExpiry === true &&
      (('useLimit' in action && action.useLimit !== undefined) ||
        ('oncePerTurn' in action && action.oncePerTurn === true))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['repeatUntilExpiry'],
        message: 'An expiry-bound trigger cannot also have a use limit',
      });
    }
    if (
      'triggerEvent' in action &&
      action.triggerEvent === 'completedRaid' &&
      timing !== 'onPlayed'
    ) {
      context.addIssue({
        code: 'custom',
        path: ['triggerEvent'],
        message: 'A completed Raid observer requires onPlayed timing',
      });
    }
    if (!DelayedCardEventTimingSchema.safeParse(timing).success) {
      context.addIssue({
        code: 'custom',
        path: abilityTiming === undefined ? ['delayedAbility', 'timing'] : ['abilityTiming'],
        message: 'delayedTrigger requires a card event timing; phase scheduling is not supported',
      });
    }
  });
}

export type DelayedTriggerAction = z.infer<ReturnType<typeof createDelayedTriggerActionSchema>>;

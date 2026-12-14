import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

/**
 * Schedules a nested ability for a closed, source-independent phase window.
 *
 * Unlike `delayedTrigger`, this does not observe a future card event.  It is a
 * one-shot time-based effect and carries one prior target-selection result into
 * the nested resolution.
 */
export function createScheduleDelayedAbilityActionSchema<
  TCardAbilitySchema extends z.ZodType,
  TScheduledAbilitySchema extends z.ZodType = z.ZodNever,
>(CardAbilitySchema: TCardAbilitySchema, ScheduledAbilitySchema?: TScheduledAbilitySchema) {
  type ScheduledTiming = 'onTurnStart' | 'onMainPhaseEnd' | 'onAttackPhaseStart';
  const delayedAbility = <const T extends readonly ScheduledTiming[]>(timings: T) => {
    const timedAbility = z.intersection(
      CardAbilitySchema,
      z.object({ timing: z.literal(timings) }),
    );
    return ScheduledAbilitySchema ? z.union([timedAbility, ScheduledAbilitySchema]) : timedAbility;
  };
  const nonEmptyResultKey = z
    .string()
    .refine((key) => key.trim().length > 0, 'resultKey must not be blank');

  return z.discriminatedUnion('triggerPlayer', [
    shapedObject({
      ...CanonicalActionBaseShape,
      type: z.literal('scheduleDelayedAbility'),
      delayedAbility: delayedAbility(['onTurnStart']),
      triggerPlayer: z.literal('opponent'),
      resultKey: nonEmptyResultKey,
      duration: z.literal('untilStartOfNextTurn'),
    }),
    shapedObject({
      ...CanonicalActionBaseShape,
      type: z.literal('scheduleDelayedAbility'),
      delayedAbility: delayedAbility(['onMainPhaseEnd', 'onAttackPhaseStart']),
      triggerPlayer: z.literal('self'),
      resultKey: nonEmptyResultKey.optional(),
      duration: z.literal('turn'),
    }),
  ]);
}

export type ScheduleDelayedAbilityAction = z.infer<
  ReturnType<
    typeof createScheduleDelayedAbilityActionSchema<z.ZodType<import('./publicTypes').CardAbility>>
  >
>;

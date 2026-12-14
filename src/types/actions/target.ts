import { z } from 'zod';

export const EffectTargetSchema = z.enum([
  'self',
  'choice',
  'opponentChoice',
  'all',
  'energyLine',
  'frontLine',
  'opponentAll',
  'opponentEnergyLine',
  'opponentFrontLine',
  'lastChosen',
  'opponentDecision',
  'lastMovedCard',
  'savedResult',
  'savedResultRemainder',
  'battleOpponent',
  'causalSource',
  'targetGroup',
] as const);
export type EffectTarget = z.infer<typeof EffectTargetSchema>;

const NON_CAUSAL_EFFECT_TARGET_VALUES = EffectTargetSchema.options.filter(
  (target) => target !== 'causalSource',
) as [Exclude<EffectTarget, 'causalSource'>, ...Exclude<EffectTarget, 'causalSource'>[]];

/**
 * Target vocabulary for action handlers that cannot yet preserve a trigger
 * context. `causalSource` is intentionally opt-in rather than globally
 * schema-valid merely because the general target vocabulary knows its name.
 */
export const NonCausalEffectTargetSchema = z.enum(NON_CAUSAL_EFFECT_TARGET_VALUES);
export type NonCausalEffectTarget = z.infer<typeof NonCausalEffectTargetSchema>;

/** Valid only on the strict post-Raid-return playCard action branch. */
export const DirectReturnedRaidBaseTargetSchema = z.literal('directReturnedRaidBase');
export type DirectReturnedRaidBaseTarget = z.infer<typeof DirectReturnedRaidBaseTargetSchema>;

/** Valid only on actions whose handlers preserve trigger context. */
export const TriggeringCardActionTargetSchema = z.literal('triggeringCard');
export type TriggeringCardActionTarget = z.infer<typeof TriggeringCardActionTargetSchema>;

type CausalSourceActionMetadata = {
  target?: string;
  isInteractive?: boolean;
  chosenTargets?: string[];
  validTargets?: string[];
  minSelection?: number;
  maxSelection?: number;
  restrictions?: {
    minSelection?: number;
    maxSelection?: number;
  };
};

/**
 * `causalSource` references the card captured by the triggering event. It is
 * never selected by the player and stale target-selection payload must not be
 * able to replace that identity.
 */
export function rejectCausalSourceInteraction<T extends z.ZodType<CausalSourceActionMetadata>>(
  schema: T,
) {
  return schema.superRefine((action, context) => {
    if (action.target !== 'causalSource') return;

    if (action.isInteractive === true) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['isInteractive'],
        message: 'causalSource is non-interactive',
      });
    }
    if ((action.chosenTargets?.length ?? 0) > 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['chosenTargets'],
        message: 'causalSource cannot use chosenTargets',
      });
    }
    if ((action.validTargets?.length ?? 0) > 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['validTargets'],
        message: 'causalSource cannot use validTargets',
      });
    }
    if (action.minSelection !== undefined || action.restrictions?.minSelection !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minSelection'],
        message: 'causalSource cannot use selection cardinality',
      });
    }
    if (action.maxSelection !== undefined || action.restrictions?.maxSelection !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxSelection'],
        message: 'causalSource cannot use selection cardinality',
      });
    }
  });
}

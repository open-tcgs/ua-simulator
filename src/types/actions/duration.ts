import z from 'zod';

export const EffectDurationSchema = z.enum(['turn', 'attack', 'permanent', 'untilStartOfNextTurn']);
export const CombatRestrictionActionDurationSchema = EffectDurationSchema.or(
  z.literal('untilEndOfTargetOwnersNextAttackPhase'),
);
export const CombatRestrictionDurationSchema = z.enum([
  'turn',
  'permanent',
  'untilStartOfNextTurn',
  'untilEndOfTargetOwnersNextAttackPhase',
]);

export type EffectDuration = z.infer<typeof EffectDurationSchema>;

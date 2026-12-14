import { z } from 'zod';

export const AbilityApReadyRestrictionFieldEffectSchema = z.object({
  type: z.literal('abilityApReadyRestriction'),
  playerId: z.string(),
  sourceCardId: z.string(),
  duration: z.literal('untilTurnChanges'),
});

export const StateChangeRestrictionFieldEffectSchema = z.object({
  type: z.literal('stateChangeRestriction'),
  restrictionKind: z.enum(['preventAutomaticReady', 'preventReady', 'skipNextReady']),
  sourceCardId: z.string(),
  playerId: z.string(),
  targetCardId: z.string(),
  targetOwner: z.string(),
  fromState: z.literal('resting'),
  toState: z.literal('active'),
  duringPhases: z.array(z.enum(['start', 'end'])),
  duration: z.enum([
    'whileSourceOnField',
    'whileSourceOnFrontLine',
    'turn',
    'untilStartOfNextTurn',
    'untilEndOfTargetOwnersNextAttackPhase',
    'untilNextReady',
  ]),
});
export type StateChangeRestrictionFieldEffect = z.infer<
  typeof StateChangeRestrictionFieldEffectSchema
>;

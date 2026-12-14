import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { CombatPairParticipantMatchSchema } from '../shared';

export const CombatPairMatchConditionSchema = shapedObject({
  type: z.literal('combatPairMatch'),
  attacker: CombatPairParticipantMatchSchema.optional(),
  blocker: CombatPairParticipantMatchSchema.optional(),
  attackerChosenBySourceThisTurn: z.boolean().optional(),
  blockerChosenBySourceThisTurn: z.boolean().optional(),
});

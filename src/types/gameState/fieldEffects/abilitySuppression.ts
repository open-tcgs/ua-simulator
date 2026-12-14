import { z } from 'zod';
import { AbilityTimingSchema } from '../../abilities';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { CardConditionSchema } from '../../rules/conditions';
import { AbilitySuppressionEffectSchema } from '../../card/suppression';

const baseAbilitySuppression = {
  type: z.literal('abilitySuppression'),
  suppressedTimings: z.array(AbilityTimingSchema).optional(),
  scope: z.enum(['all', 'base']).optional(),
  conditions: z.array(CardConditionSchema).optional(),
  sourceCardId: z.string(),
  playerId: z.string(),
};

export const BattleOpponentAbilitySuppressionFieldEffectSchema = z.object({
  ...baseAbilitySuppression,
  targetMode: z.literal('battleOpponent'),
  target: z.literal('battleOpponent'),
  sourceAbilityId: z.string(),
  sourceTiming: AbilityTimingSchema,
  duration: z.literal('whileSourceOnField'),
});

export const RestrictionAbilitySuppressionFieldEffectSchema = z.object({
  ...baseAbilitySuppression,
  targetMode: z.literal('restriction'),
  targetRestrictions: CardRestrictionsSchema,
  sourceAbilityId: z.string().optional(),
  sourceTiming: AbilityTimingSchema.optional(),
  duration: z.enum(['turn', 'attack', 'permanent', 'untilStartOfNextTurn', 'whileSourceOnField']),
});

export const SnapshotAbilitySuppressionFieldEffectSchema = z.object({
  ...baseAbilitySuppression,
  targetMode: z.literal('snapshot'),
  targetCardIds: z.array(z.string()),
  targetRestrictions: CardRestrictionsSchema.optional(),
  sourceAbilityId: z.string().optional(),
  sourceTiming: AbilityTimingSchema.optional(),
  duration: z.enum(['turn', 'attack', 'permanent', 'untilStartOfNextTurn', 'whileSourceOnField']),
});

export const CardAbilitySuppressionFieldEffectSchema = AbilitySuppressionEffectSchema.extend({
  type: z.literal('abilitySuppression'),
  targetMode: z.literal('card'),
  targetCardId: z.string(),
  sourceCardId: z.string(),
  sourceAbilityId: z.string().optional(),
  playerId: z.string(),
  legacyMarker: z.literal(true).optional(),
});

export const AbilitySuppressionFieldEffectSchema = z.union([
  BattleOpponentAbilitySuppressionFieldEffectSchema,
  RestrictionAbilitySuppressionFieldEffectSchema,
  SnapshotAbilitySuppressionFieldEffectSchema,
  CardAbilitySuppressionFieldEffectSchema,
]);

export type BattleOpponentAbilitySuppressionFieldEffect = z.infer<
  typeof BattleOpponentAbilitySuppressionFieldEffectSchema
>;
export type RestrictionAbilitySuppressionFieldEffect = z.infer<
  typeof RestrictionAbilitySuppressionFieldEffectSchema
>;
export type SnapshotAbilitySuppressionFieldEffect = z.infer<
  typeof SnapshotAbilitySuppressionFieldEffectSchema
>;
export type AbilitySuppressionFieldEffect = z.infer<typeof AbilitySuppressionFieldEffectSchema>;

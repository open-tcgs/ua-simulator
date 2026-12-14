import { z } from 'zod';
import { AbilityTimingSchema } from '../../abilities';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { KeywordSchema } from '../../primitives/keywords';
import { CardConditionSchema } from '../../rules/conditions';
const base = {
  type: z.literal('keywordRemoval'),
  keyword: KeywordSchema,
  count: z.number().optional(),
  conditions: z.array(CardConditionSchema).optional(),
  sourceCardId: z.string(),
  playerId: z.string(),
};
export const BattleOpponentKeywordRemovalFieldEffectSchema = z.object({
  ...base,
  targetMode: z.literal('battleOpponent').optional(),
  target: z.literal('battleOpponent'),
  sourceAbilityId: z.string(),
  sourceTiming: AbilityTimingSchema,
  duration: z.literal('whileSourceOnField'),
});
export const RestrictionKeywordRemovalFieldEffectSchema = z.object({
  ...base,
  targetMode: z.literal('restriction'),
  targetRestrictions: CardRestrictionsSchema,
  sourceAbilityId: z.string().optional(),
  sourceTiming: AbilityTimingSchema.optional(),
  duration: z.enum(['turn', 'attack', 'permanent', 'untilStartOfNextTurn']),
});
export const SnapshotKeywordRemovalFieldEffectSchema = z.object({
  ...base,
  targetMode: z.literal('snapshot'),
  targetCardIds: z.array(z.string()),
  targetRestrictions: CardRestrictionsSchema.optional(),
  sourceAbilityId: z.string().optional(),
  sourceTiming: AbilityTimingSchema.optional(),
  duration: z.enum(['turn', 'attack', 'permanent', 'untilStartOfNextTurn']),
});
export type BattleOpponentKeywordRemovalFieldEffect = z.infer<
  typeof BattleOpponentKeywordRemovalFieldEffectSchema
>;
export type RestrictionKeywordRemovalFieldEffect = z.infer<
  typeof RestrictionKeywordRemovalFieldEffectSchema
>;
export type SnapshotKeywordRemovalFieldEffect = z.infer<
  typeof SnapshotKeywordRemovalFieldEffectSchema
>;

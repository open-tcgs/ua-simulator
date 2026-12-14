import { z } from 'zod';
import { DynamicCountSchema } from '../abilities/counts/schema';
import { CardConditionSchema } from '../rules/conditions';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { EffectDurationSchema } from './duration';
import { EffectTargetSchema, rejectCausalSourceInteraction } from './target';
import { shapedObject, KeywordEntrySchema, KeywordSchema } from '../primitives';
import { CanonicalActionBaseShape, ResultCountModeSchema, SavedResultTargetShape } from './base';

export const GainKeywordActionSchema = rejectCausalSourceInteraction(
  shapedObject({
    ...CanonicalActionBaseShape,
    ...SavedResultTargetShape,
    type: z.literal('gainKeyword'),
    target: EffectTargetSchema.optional(),
    keyword: z.union([KeywordSchema, KeywordEntrySchema]),
    count: z.number().optional(),
    dynamicKeywordCount: z.lazy(() => DynamicCountSchema).optional(),
    duration: EffectDurationSchema.optional(),
    firstAttackThisTurn: z.literal(true).optional(),
    resultCountMode: ResultCountModeSchema.optional(),
    restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    conditionalValue: z
      .array(
        shapedObject({
          conditions: z.array(CardConditionSchema).optional(),
          value: z.union([KeywordSchema, KeywordEntrySchema]),
        }),
      )
      .optional(),
  }),
).refine(
  (action) =>
    !action.firstAttackThisTurn ||
    ((action.keyword === 'snipe' || action.keyword === 'impact') &&
      action.duration === undefined &&
      action.dynamicKeywordCount === undefined &&
      action.conditionalValue === undefined),
  { message: 'firstAttackThisTurn requires a fixed Snipe or Impact grant without a duration' },
);

export type GainKeywordAction = z.infer<typeof GainKeywordActionSchema>;

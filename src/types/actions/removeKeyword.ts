import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject, KeywordSchema } from '../primitives';
import { CanonicalActionBaseShape, SavedResultTargetShape } from './base';

export const RemoveKeywordActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  ...SavedResultTargetShape,
  type: z.literal('removeKeyword'),
  target: NonCausalEffectTargetSchema.optional(),
  keyword: KeywordSchema,
  count: z.number().optional(),
  duration: EffectDurationSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type RemoveKeywordAction = z.infer<typeof RemoveKeywordActionSchema>;

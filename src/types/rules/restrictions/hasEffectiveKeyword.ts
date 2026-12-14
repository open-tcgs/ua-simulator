import { z } from 'zod';
import { KeywordSchema } from './shared';

export const hasEffectiveKeywordRestrictionShape = {
  hasEffectiveKeyword: KeywordSchema.optional(),
  hasEffectiveKeywordValue: z.number().finite().int().positive().optional(),
};

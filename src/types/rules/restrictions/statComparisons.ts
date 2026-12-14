import { z, StatComparisonSchema } from './shared';

export const statComparisonsRestrictionShape = {
  statComparisons: z.array(StatComparisonSchema).optional(),
};

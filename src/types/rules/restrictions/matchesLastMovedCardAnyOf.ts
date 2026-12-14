import { z, LastMovedCardComparableAttributeSchema } from './shared';

export const matchesLastMovedCardAnyOfRestrictionShape = {
  matchesLastMovedCardAnyOf: z.array(LastMovedCardComparableAttributeSchema).optional(),
};

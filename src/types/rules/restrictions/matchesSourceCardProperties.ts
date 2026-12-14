import { z, SourceCardComparablePropertySchema } from './shared';

export const matchesSourceCardPropertiesRestrictionShape = {
  matchesSourceCardProperties: z.array(SourceCardComparablePropertySchema).optional(),
};

import { z, ChosenCardComparablePropertySchema } from './shared';

export const matchesChosenCardPropertiesRestrictionShape = {
  matchesChosenCardProperties: z.array(ChosenCardComparablePropertySchema).optional(),
};

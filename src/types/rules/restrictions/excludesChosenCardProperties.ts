import { z, ChosenCardComparablePropertySchema } from './shared';

export const excludesChosenCardPropertiesRestrictionShape = {
  excludesChosenCardProperties: z.array(ChosenCardComparablePropertySchema).optional(),
};

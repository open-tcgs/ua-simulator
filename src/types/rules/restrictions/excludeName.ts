import { z, NamePatternSchema } from './shared';

export const excludeNameRestrictionShape = {
  excludeName: z.union([NamePatternSchema, z.array(NamePatternSchema)]).optional(),
};

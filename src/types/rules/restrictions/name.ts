import { z, NamePatternSchema } from './shared';

export const nameRestrictionShape = {
  name: z.union([NamePatternSchema, z.array(NamePatternSchema)]).optional(),
};

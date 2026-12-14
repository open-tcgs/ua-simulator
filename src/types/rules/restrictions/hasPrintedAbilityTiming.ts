import { z, AbilityTimingSchema } from './shared';

export const hasPrintedAbilityTimingRestrictionShape = {
  hasPrintedAbilityTiming: z.union([AbilityTimingSchema, z.array(AbilityTimingSchema)]).optional(),
};

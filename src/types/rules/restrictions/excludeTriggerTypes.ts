import { z, TriggerTypeSchema } from './shared';

export const excludeTriggerTypesRestrictionShape = {
  excludeTriggerTypes: z.array(TriggerTypeSchema).optional(),
};

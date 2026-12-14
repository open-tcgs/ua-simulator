import { z, ZonesSchema } from './shared';

export const zonesRestrictionShape = {
  zones: z.array(ZonesSchema).optional(),
};

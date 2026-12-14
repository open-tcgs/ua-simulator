import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { RAID_CHECK_PROPERTIES } from '../shared';

export const IsRaidedConditionSchema = shapedObject({
  type: z.literal('isRaided'),
  value: z.boolean().optional(),
  checkProperty: z.enum(RAID_CHECK_PROPERTIES).optional(),
});

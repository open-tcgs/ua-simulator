import { z } from 'zod';
import { shapedObject } from '../../../primitives';

/**
 * Verifies the exact base captured by an onRaidedTopReturnedToHand event.
 * Both properties are required so cards cannot accidentally broaden this
 * context-only condition into a generic sideline card query.
 */
export const DirectReturnedRaidBaseRestrictionConditionSchema = shapedObject({
  type: z.literal('directReturnedRaidBaseRestriction'),
  restrictions: z
    .object({
      energyMax: z.number().nonnegative(),
      zones: z.tuple([z.literal('sidelined')]),
    })
    .strict(),
});

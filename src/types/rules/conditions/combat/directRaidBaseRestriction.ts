import { z } from 'zod';
import { shapedObject } from '../../../primitives';

/** Matches the one direct Raid base named by `raidedCard`, never a deeper card. */
export const DirectRaidBaseRestrictionConditionSchema = shapedObject({
  type: z.literal('directRaidBaseRestriction'),
  restrictions: z
    .object({
      energyMin: z.number().nonnegative().optional(),
      bpMin: z.number().optional(),
      affinity: z.string().trim().min(1).optional(),
    })
    .strict()
    .refine(
      ({ energyMin, bpMin, affinity }) =>
        energyMin !== undefined || bpMin !== undefined || affinity !== undefined,
      {
        message:
          'A direct Raid base restriction requires an energy minimum, BP minimum, or affinity',
      },
    ),
});

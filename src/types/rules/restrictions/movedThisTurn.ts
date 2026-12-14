import { z } from 'zod';
import { shapedObject } from '../../primitives';

const MovedThisTurnRestrictionSchema = shapedObject({
  betweenLines: z.literal(true),
  excludePhase: z.literal('movement').optional(),
});

export type MovedThisTurnRestriction = z.infer<typeof MovedThisTurnRestrictionSchema>;

export const movedThisTurnRestrictionShape = {
  movedThisTurn: MovedThisTurnRestrictionSchema.optional(),
};

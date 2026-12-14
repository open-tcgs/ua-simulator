import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { ActionZonesSchema } from '../../primitives';

export const DetachFromUnderCostShape = {
  detachFromUnder: z
    .object({
      count: z.number(),
      destinationZone: ActionZonesSchema,
      scope: z.enum(['self', 'field']).optional(),
      restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    })
    .optional(),
};

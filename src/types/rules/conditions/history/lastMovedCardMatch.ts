import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { CardRestrictionsSchema } from '../shared';

export const LastMovedCardMatchConditionSchema = shapedObject({
  type: z.literal('lastMovedCardMatch'),
  savedBpReferenceKey: z.string().min(1).optional(),
  baseRequiredEnergyMin: z.number().nonnegative().optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

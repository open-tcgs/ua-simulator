import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { CardRestrictionsSchema } from '../shared';

export const TriggeringCardMatchConditionSchema = shapedObject({
  type: z.literal('triggeringCardMatch'),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  attackingPlayer: z.literal('self').optional(),
});

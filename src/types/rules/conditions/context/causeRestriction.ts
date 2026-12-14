import { z } from 'zod';
import { shapedObject } from '../../../primitives';
import { CardRestrictionsSchema } from '../shared';

export const CauseRestrictionConditionSchema = shapedObject({
  type: z.literal('causeRestriction'),
  causeRestriction: z.lazy(() => CardRestrictionsSchema),
});

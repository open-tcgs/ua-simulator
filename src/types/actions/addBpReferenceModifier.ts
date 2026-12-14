import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';
import { CardRestrictionsSchema } from '../rules/restrictions';

export const AddBpReferenceModifierActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('addBpReferenceModifier'),
  amount: z.number(),
  optional: z.boolean().optional(),
  referenceRestrictions: z.lazy(() => CardRestrictionsSchema),
  duration: z.literal('turn'),
});

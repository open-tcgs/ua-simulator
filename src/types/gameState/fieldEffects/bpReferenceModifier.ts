import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';

export const BpReferenceModifierFieldEffectSchema = z.object({
  type: z.literal('bpReferenceModifier'),
  id: z.string(),
  sourceCardId: z.string(),
  playerId: z.string(),
  amount: z.number(),
  optional: z.boolean().optional(),
  referenceRestrictions: z.lazy(() => CardRestrictionsSchema),
  duration: z.literal('turn'),
});

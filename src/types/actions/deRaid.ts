import { z } from 'zod';
import { ActionZonesSchema } from '../primitives';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { CardVisibilitySchema } from '../card/visibility';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const DeRaidActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('deRaid'),
  target: NonCausalEffectTargetSchema,
  destinationZone: ActionZonesSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  moveLocation: z.enum(['top', 'bottom']).optional(),
  detachBase: z.boolean().optional(),
  visibility: CardVisibilitySchema.optional(),
  /** Captures the exact base promoted or detached by this de-Raid for a same-resolution follow-up. */
  saveResultAs: z.string().trim().min(1).optional(),
});

export type DeRaidAction = z.infer<typeof DeRaidActionSchema>;

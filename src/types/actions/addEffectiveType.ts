import { z } from 'zod';
import { CardTypeSchema } from '../card/properties';
import { shapedObject, ZonesSchema } from '../primitives';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { CanonicalActionBaseShape } from './base';

/**
 * Adds a type only for restriction matching. Continuous sources are evaluated
 * at query time; a resolving source may later materialize a field effect.
 */
export const AddEffectiveTypeActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('addEffectiveType'),
  effectiveType: CardTypeSchema,
  restrictions: z.lazy(() => CardRestrictionsSchema),
  // Optional scope limiting which evaluating ability source cards observe this
  // added type (e.g. only your yellow <Terrible Tornado> and <Hellish Blizzard>).
  abilitySourceRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  targetZones: z.array(ZonesSchema).min(1),
  // Intrinsic self-only effects remain active when the source card is outside
  // the field. This must be explicit so ordinary field auras stay field-only.
  intrinsic: z.boolean().optional(),
  duration: z.enum(['turn', 'permanent']).optional(),
});

export type AddEffectiveTypeAction = z.infer<typeof AddEffectiveTypeActionSchema>;

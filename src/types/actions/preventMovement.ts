import { z } from 'zod';
import { ActionZonesSchema } from '../primitives';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const MovementRestrictionScopeSchema = z.enum(['ownAbility', 'targetTurnLineMovement']);

export const PreventMovementActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('preventMovement'),
  target: NonCausalEffectTargetSchema.optional(),
  targetCardIds: z.array(z.string()).optional(),
  sourceZone: ActionZonesSchema.optional(),
  destinationZone: ActionZonesSchema.optional(),
  scope: MovementRestrictionScopeSchema.optional(),
  duration: EffectDurationSchema.optional(),
});

export type PreventMovementAction = z.infer<typeof PreventMovementActionSchema>;

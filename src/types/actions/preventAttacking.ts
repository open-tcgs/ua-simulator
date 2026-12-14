import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { CombatRestrictionActionDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const PreventAttackingActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('preventAttacking'),
  target: NonCausalEffectTargetSchema.optional(),
  targetCardIds: z.array(z.string()).optional(),
  duration: CombatRestrictionActionDurationSchema.optional(),
  playerAttackLimit: z.number().int().nonnegative().optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type PreventAttackingAction = z.infer<typeof PreventAttackingActionSchema>;

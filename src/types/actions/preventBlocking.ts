import { z } from 'zod';
import { SidelineInsteadSchema, validateTargetReplacement } from './conditionalTargetEffect';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { CombatRestrictionActionDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const BlockingRestrictionScopeSchema = z.object({
  type: z.literal('firstAttackByRestrictedCardOpponent'),
});

export const PreventBlockingActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('preventBlocking'),
  replaceIf: z.lazy(() => SidelineInsteadSchema).optional(),
  target: NonCausalEffectTargetSchema.optional(),
  targetCardIds: z.array(z.string()).optional(),
  duration: CombatRestrictionActionDurationSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  blockingScope: BlockingRestrictionScopeSchema.optional(),
  attackerRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
}).superRefine((action, ctx) => {
  validateTargetReplacement(action, ctx);
  if (!action.blockingScope) return;
  if (action.duration === undefined || action.duration === 'turn') return;

  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path: ['duration'],
    message: 'first-attack blocking restrictions must end this turn',
  });
});

export type PreventBlockingAction = z.infer<typeof PreventBlockingActionSchema>;
export type BlockingRestrictionScope = z.infer<typeof BlockingRestrictionScopeSchema>;

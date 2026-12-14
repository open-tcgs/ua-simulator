import { z } from 'zod';
import { AbilityTimingSchema } from '../abilities';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const TriggerAbilityActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('triggerAbility'),
  abilityTiming: AbilityTimingSchema.optional(),
  abilityId: z.string().optional(),
  asSource: z.literal(true).optional(),
  target: NonCausalEffectTargetSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
}).superRefine((action, context) => {
  if (!action.asSource) return;
  if (
    action.target !== 'choice' ||
    (action.abilityTiming !== 'onAttack' && action.abilityTiming !== 'onPlayed') ||
    action.abilityId !== undefined ||
    action.isInteractive === false
  ) {
    context.addIssue({
      code: 'custom',
      path: ['asSource'],
      message: 'Borrow only When Attacking or When Played from a chosen donor without abilityId',
    });
  }
  const restrictions = action.restrictions;
  if (
    restrictions?.targetField !== 'self' ||
    restrictions.type !== 'character' ||
    restrictions.maxSelection !== 1 ||
    !restrictions.zones?.length ||
    restrictions.zones.some((zone) => zone !== 'frontLine' && zone !== 'energyLine')
  ) {
    context.addIssue({
      code: 'custom',
      path: ['restrictions'],
      message: 'Borrowed abilities require a choice of at most one own field character',
    });
  }
});

export type TriggerAbilityAction = z.infer<typeof TriggerAbilityActionSchema>;

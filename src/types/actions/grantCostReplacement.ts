import { z } from 'zod';
import { AbilityTimingSchema } from '../abilities';
import { AbilityCostSchema } from '../abilities/cost';
import { CardRestrictionsSchema, type CardRestrictions } from '../rules/restrictions/schema';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

function matchesNamedAlly(restrictions?: CardRestrictions): boolean {
  return (
    restrictions?.targetField === 'self' && !!restrictions.name && !!restrictions.color?.length
  );
}

export const GrantCostReplacementActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('grantCostReplacement'),
  target: NonCausalEffectTargetSchema.optional(),
  timing: AbilityTimingSchema,
  replace: AbilityCostSchema,
  with: AbilityCostSchema,
  optional: z.boolean().optional(),
  nextMatchingActivation: z.literal(true).optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
}).refine(
  (action) =>
    !action.nextMatchingActivation ||
    (!action.target &&
      action.timing === 'activateMain' &&
      action.optional === false &&
      action.replace.ap === 1 &&
      Object.keys(action.replace).length === 1 &&
      Object.keys(action.with).length === 0 &&
      matchesNamedAlly(action.restrictions)),
  { message: 'Next activation requires a mandatory 1 AP waiver for a friendly name and color.' },
);

export type GrantCostReplacementAction = z.infer<typeof GrantCostReplacementActionSchema>;

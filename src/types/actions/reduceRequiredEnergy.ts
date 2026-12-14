import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { affinityRestrictionShape } from '../rules/restrictions/affinity';
import { cardsUnderCountRestrictionShape } from '../rules/restrictions/cardsUnderCount';
import { CardConditionSchema } from '../rules/conditions';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { DynamicCountSchema } from '../abilities/counts';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const RequiredEnergyReductionScopeSchema = z.enum(['play', 'raid']);

export const ReduceRequiredEnergyActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('reduceRequiredEnergy'),
  target: NonCausalEffectTargetSchema.optional(),
  amount: z.number().optional(),
  conditionalValue: z
    .array(
      shapedObject({
        conditions: z.array(CardConditionSchema).optional(),
        value: z.number(),
      }),
    )
    .optional(),
  dynamicCount: z.lazy(() => DynamicCountSchema).optional(),
  duration: EffectDurationSchema.optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  appliesTo: z.array(RequiredEnergyReductionScopeSchema).optional(),
  // This provider grants the reduction only when it is the chosen Raid base.
  raidBase: z.literal('self').optional(),
  raidBaseRestrictions: shapedObject({
    affinity: affinityRestrictionShape.affinity,
    ...cardsUnderCountRestrictionShape,
  }).optional(),
}).superRefine((action, context) => {
  const restrictions = action.raidBaseRestrictions;
  if (!restrictions) return;
  if (
    action.target !== 'self' ||
    action.appliesTo?.length !== 1 ||
    action.appliesTo[0] !== 'raid' ||
    action.raidBase !== undefined ||
    (!restrictions.affinity && !restrictions.cardsUnderCount)
  ) {
    context.addIssue({
      code: 'custom',
      path: ['raidBaseRestrictions'],
      message:
        'A chosen-base restriction requires a self Raid-only reduction and a base affinity or undercard count',
    });
  }
});

export type RequiredEnergyReductionScope = z.infer<typeof RequiredEnergyReductionScopeSchema>;
export type ReduceRequiredEnergyAction = z.infer<typeof ReduceRequiredEnergyActionSchema>;

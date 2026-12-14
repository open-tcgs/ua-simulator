import { z } from 'zod';
import { validTargetingTaxCount } from '../abilities/cost/sidelineCount';
import { AbilityCostSchema } from '../abilities/cost';
import { CardRestrictionsSchema } from './restrictions';
import { CardConditionSchema } from './conditions';
import { TriggerTypeSchema } from '../abilities';
import { ActionZonesSchema, ZonesSchema } from '../primitives';
import { EffectDurationSchema } from '../actions/duration';

export const ProtectionSourceSchema = z.enum(['ability', 'character', 'event', 'trigger']);
export type ProtectionSource = z.infer<typeof ProtectionSourceSchema>;

import { ActionTypeSchema } from '../actions/actionTypes';

export const ProtectedActionSchema = z.union([
  z.enum(['choose', 'sideline', 'modifyBP', 'moveToZone', 'snipe', 'all']),
  ActionTypeSchema,
]);
export type ProtectedAction = z.infer<typeof ProtectedActionSchema>;

export const ProtectionOperationStateSchema = z.union([
  z.enum(['active', 'resting', 'freeze']),
  z.number(),
]);
export type ProtectionOperationState = z.infer<typeof ProtectionOperationStateSchema>;

export const ProtectionOperationContextSchema = z.union([
  z.strictObject({
    requestedState: ProtectionOperationStateSchema,
    effectiveState: ProtectionOperationStateSchema,
    sourcePlayZone: z.string().optional(),
  }),
  z.strictObject({ sourcePlayZone: z.string() }),
]);
export type ProtectionOperationContext = z.infer<typeof ProtectionOperationContextSchema>;

export const ProtectionEnforcementSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('block') }),
  z.object({ mode: z.literal('tax'), cost: z.lazy(() => AbilityCostSchema) }),
]);
export type ProtectionEnforcement = z.infer<typeof ProtectionEnforcementSchema>;

export const ProtectionRuleSchema = z
  .object({
    sources: z.array(ProtectionSourceSchema).optional(),
    triggerTypes: z.array(z.lazy(() => TriggerTypeSchema)).optional(),
    actions: z.array(ProtectedActionSchema).optional(),
    /** Restrict modifyBP protection to modifiers with the given sign. */
    modifierSign: z.literal('negative').optional(),
    targetState: z.literal('resting').optional(),
    sourceOwner: z.enum(['opponent', 'self', 'any']).optional(),
    sourceRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    conditions: z.array(z.lazy(() => CardConditionSchema)).optional(),
    protectedBy: z.string().optional(),
    enforcement: ProtectionEnforcementSchema.optional(),
    destinationZone: ActionZonesSchema.optional(),
    duration: z.lazy(() => EffectDurationSchema).optional(),
    excludedSourceTimings: z.array(z.string()).optional(),
    sourcePlayZones: z.array(ZonesSchema).min(1).optional(),
  })
  .strict()
  .superRefine((rule, ctx) => {
    if (rule.enforcement?.mode === 'tax' && !validTargetingTaxCount(rule.enforcement.cost)) {
      ctx.addIssue({
        code: 'custom',
        path: ['enforcement', 'cost'],
        message: 'A targeting tax requires a fixed positive hand count for a hand payment.',
      });
    }
    if (rule.modifierSign && rule.enforcement?.mode === 'tax') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['enforcement', 'mode'],
        message: 'modifierSign is only valid for block protection',
      });
    }
    if (rule.modifierSign && (rule.actions?.length !== 1 || rule.actions[0] !== 'modifyBP')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['actions'],
        message: 'modifierSign is only valid with actions: ["modifyBP"]',
      });
    }
    if (rule.targetState !== undefined) {
      if (rule.actions?.length !== 1 || rule.actions[0] !== 'switchState') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['actions'],
          message: 'targetState is only valid with actions: ["switchState"]',
        });
      }
      if (rule.enforcement?.mode === 'tax') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['enforcement', 'mode'],
          message: 'targetState is only valid for block protection',
        });
      }
    }
  });

export type ProtectionRule = z.infer<typeof ProtectionRuleSchema>;

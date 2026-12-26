import { z } from 'zod';
import { CardConditionSchema } from '../rules/conditions';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { AbilityTimingSchema } from '../abilities';
import { ActionZonesSchema } from '../primitives';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';
import { TargetGroupSchema } from './targetGroups';
import { AbilityCostSchema } from '../abilities/cost/schema';

export const REPLACEMENT_EFFECT_TYPES = [
  'battleLossToEnergyLine',
  'battleLossToEnergyLineSelf',
  'battleLossToDeckBottom',
  'battleLossHandToDeckBottom',
  'battleLossStaysSelf',
  'battleLossToRemoval',
  'battleLossToHand',
  'battleLossStays',
  'cannotAttack',
  'cannotBlock',
  'raidTarget',
  'sacrificeInstead',
  'sidelineOtherInstead',
  'sidelineHandCardInstead',
  'raidTopSidelineInstead',
  'sidelineRaidTopInstead',
  'raidTopReturnToHandInstead',
  'underCardSidelineInstead',
  'moveToEnergyInstead',
  'placeTopDeckUnderInstead',
  'sidelinedToEnergyLine',
  'specialTriggerHandRedirect',
  'triggerSubstitution',
  'targetPromptReplacement',
  'doesNotLeaveInstead',
  'preventOpponentRest',
  'cannotReturnToHand',
  'sidelineAtAttackPhaseEndInstead',
  'sidelineLifeCardInstead',
  'zeroBpToRemoval',
  'sidelineSourceInstead',
  'sidelineRaidBaseInstead',
  'drawRedirect',
] as const;

export const ReplacementEffectTypeSchema = z.enum(REPLACEMENT_EFFECT_TYPES);
export type ReplacementEffectType = z.output<typeof ReplacementEffectTypeSchema>;

const LEGACY_REPLACEMENT_EFFECT_TYPES = [
  'battleLossToEnergyLine',
  'battleLossToRemoval',
  'battleLossToHand',
  'battleLossStays',
  'cannotAttack',
  'cannotBlock',
  'raidTarget',
  'sacrificeInstead',
  'sidelineOtherInstead',
  'sidelineHandCardInstead',
  'sidelinedToEnergyLine',
  'specialTriggerHandRedirect',
  'triggerSubstitution',
  'targetPromptReplacement',
  'doesNotLeaveInstead',
  'preventOpponentRest',
  'cannotReturnToHand',
  'sidelineAtAttackPhaseEndInstead',
  'sidelineLifeCardInstead',
  'zeroBpToRemoval',
] as const;

export const DEPARTURE_CAUSES = [
  'ability',
  'battle',
  'trigger',
  'opponentAbility',
  'opponentEffect',
  'opponentCharacter',
  'opponentEvent',
  'opponentTrigger',
  'bpReductionToZero',
] as const;

export const DepartureCauseSchema = z.enum(DEPARTURE_CAUSES);
export type DepartureCause = z.infer<typeof DepartureCauseSchema>;

const DepartureReplacementCostSchema = AbilityCostSchema.pick({
  resting: true,
  placeFromHandToSideline: true,
  sidelineCount: true,
})
  .extend({
    resting: z.literal(true),
    placeFromHandToSideline: z.literal(true),
    sidelineCount: z.int().positive(),
  })
  .strict();
export type DepartureReplacementCost = z.infer<typeof DepartureReplacementCostSchema>;

const RaidTopDepartureCausesSchema = z
  .array(z.enum(['battle', 'opponentAbility']))
  .min(1)
  .max(2)
  .refine((causes) => new Set(causes).size === causes.length, {
    message: 'departureCauses must not contain duplicate causes',
  });

const UnderCardSidelineDepartureCausesSchema = z
  .array(z.enum(['opponentAbility', 'opponentTrigger']))
  .min(1)
  .max(2)
  .refine((causes) => new Set(causes).size === causes.length, {
    message: 'departureCauses must not contain duplicate causes',
  });

const SidelineReplacementDepartureDestinationsSchema = z.tuple([z.literal('sidelined')]);
const SidelineReplacementExcludedKindsSchema = z.tuple([z.literal('bpReductionToZero')]);

const SidelineReplacementFields = {
  departureDestinations: SidelineReplacementDepartureDestinationsSchema,
  excludeDepartureKinds: SidelineReplacementExcludedKindsSchema,
  protectedRestrictions: z.lazy(() => CardRestrictionsSchema),
  optional: z.literal(true),
};

const SidelineReplacementCommonForbiddenFields = {
  conditions: z.never().optional(),
  executeIfCount: z.never().optional(),
  isInteractive: z.never().optional(),
  chosenTargets: z.never().optional(),
  validTargets: z.never().optional(),
  targetReplacementEffectId: z.never().optional(),
  duration: z.never().optional(),
  oneShot: z.never().optional(),
  allowOwnAbility: z.never().optional(),
  destinationZone: z.never().optional(),
  consume: z.never().optional(),
  restrictions: z.never().optional(),
  replacementRestrictions: z.never().optional(),
  triggerSubstitution: z.never().optional(),
  activationMatcher: z.never().optional(),
  targetReplacement: z.never().optional(),
};

export const SidelineSourceReplacementActionSchema = shapedObject({
  type: z.literal('replacementEffect'),
  effectType: z.literal('sidelineSourceInstead'),
  ...SidelineReplacementFields,
  ...SidelineReplacementCommonForbiddenFields,
  onSuccess: z.never().optional(),
});

const SidelineRaidBaseSuccessActionSchema = shapedObject({
  type: z.literal('draw'),
  count: z.literal(1),
  targetPlayer: z.literal('self').optional(),
});

const SidelineRaidBaseSuccessSchema = shapedObject({
  actions: z.tuple([SidelineRaidBaseSuccessActionSchema]),
});

export const SidelineRaidBaseReplacementActionSchema = shapedObject({
  type: z.literal('replacementEffect'),
  effectType: z.literal('sidelineRaidBaseInstead'),
  ...SidelineReplacementFields,
  ...SidelineReplacementCommonForbiddenFields,
  onSuccess: SidelineRaidBaseSuccessSchema,
});

const RaidTopHandPaymentRestrictionsSchema = shapedObject({
  zones: z.tuple([z.literal('hand')]),
  minSelection: z.literal(1),
  maxSelection: z.literal(1),
});

export const RaidTopSidelineReplacementActionSchema = shapedObject({
  type: z.literal('replacementEffect'),
  effectType: z.literal('raidTopSidelineInstead'),
  directRaidBaseRestrictions: shapedObject({ energyMin: z.number().nonnegative() }),
  departureCauses: RaidTopDepartureCausesSchema,
  replacementRestrictions: RaidTopHandPaymentRestrictionsSchema,
  // These placeholders retain the common EffectAction property surface for
  // TypeScript consumers while `never` keeps the strict branch from
  // accepting generic action/legacy replacement configuration at runtime.
  conditions: z.never().optional(),
  executeIfCount: z.never().optional(),
  isInteractive: z.never().optional(),
  chosenTargets: z.never().optional(),
  validTargets: z.never().optional(),
  targetReplacementEffectId: z.never().optional(),
  duration: z.never().optional(),
  oneShot: z.never().optional(),
  allowOwnAbility: z.never().optional(),
  destinationZone: z.never().optional(),
  consume: z.never().optional(),
  restrictions: z.never().optional(),
  triggerSubstitution: z.never().optional(),
  activationMatcher: z.never().optional(),
  targetReplacement: z.never().optional(),
});

/**
 * Mandatory, source-scoped replacement for a qualifying Raid top leaving a
 * field line. Unlike raidTopSidelineInstead it never creates a choice or
 * payment contract: the top is returned to hand and its full stack splits.
 */
export const RaidTopReturnToHandReplacementActionSchema = shapedObject({
  type: z.literal('replacementEffect'),
  effectType: z.literal('raidTopReturnToHandInstead'),
  conditions: z.never().optional(),
  executeIfCount: z.never().optional(),
  isInteractive: z.never().optional(),
  chosenTargets: z.never().optional(),
  validTargets: z.never().optional(),
  targetReplacementEffectId: z.never().optional(),
  duration: z.never().optional(),
  oneShot: z.never().optional(),
  allowOwnAbility: z.never().optional(),
  destinationZone: z.never().optional(),
  consume: z.never().optional(),
  restrictions: z.never().optional(),
  replacementRestrictions: z.never().optional(),
  triggerSubstitution: z.never().optional(),
  activationMatcher: z.never().optional(),
  targetReplacement: z.never().optional(),
});

const SidelineRaidTopReplacementActionSchema = RaidTopReturnToHandReplacementActionSchema.extend({
  effectType: z.literal('sidelineRaidTopInstead'),
});

export const UnderCardSidelineReplacementActionSchema = shapedObject({
  type: z.literal('replacementEffect'),
  effectType: z.literal('underCardSidelineInstead'),
  conditions: z.array(z.lazy(() => CardConditionSchema)).optional(),
  destinationZone: ActionZonesSchema.optional(),
  departureCauses: UnderCardSidelineDepartureCausesSchema.optional(),
  departureDestinations: z
    .array(z.enum(['sidelined', 'removal', 'hand', 'deck', 'life', 'under']))
    .min(1)
    .optional(),
  executeIfCount: z.never().optional(),
  isInteractive: z.never().optional(),
  chosenTargets: z.never().optional(),
  validTargets: z.never().optional(),
  targetReplacementEffectId: z.never().optional(),
  duration: z.never().optional(),
  oneShot: z.never().optional(),
  allowOwnAbility: z.never().optional(),
  consume: z.never().optional(),
  restrictions: z.never().optional(),
  replacementRestrictions: z.never().optional(),
  triggerSubstitution: z.never().optional(),
  activationMatcher: z.never().optional(),
  targetReplacement: z.never().optional(),
});

/**
 * Closed loser-owned battle-loss replacement. Unlike the legacy winner-owned
 * replacement effects, this action is only meaningful on the losing source
 * character and accepts conditions as its sole modifier.
 */
const DefenderBattleLossReplacementActionSchema = shapedObject({
  type: z.literal('replacementEffect'),
  effectType: z.enum(['battleLossToEnergyLineSelf', 'battleLossStaysSelf']),
  conditions: z.array(z.lazy(() => CardConditionSchema)).optional(),
  executeIfCount: z.never().optional(),
  isInteractive: z.never().optional(),
  chosenTargets: z.never().optional(),
  validTargets: z.never().optional(),
  targetReplacementEffectId: z.never().optional(),
  duration: z.never().optional(),
  oneShot: z.never().optional(),
  allowOwnAbility: z.never().optional(),
  destinationZone: z.never().optional(),
  consume: z.never().optional(),
  restrictions: z.never().optional(),
  replacementRestrictions: z.never().optional(),
  triggerSubstitution: z.never().optional(),
  activationMatcher: z.never().optional(),
  targetReplacement: z.never().optional(),
});

const MoveToEnergyInsteadSchema = shapedObject({
  ...SidelineReplacementCommonForbiddenFields,
  type: z.literal('replacementEffect'),
  effectType: z.literal('moveToEnergyInstead'),
  departureCauses: z.tuple([z.literal('opponentAbility')]),
  optional: z.literal(true),
});

const PlaceTopDeckUnderInsteadSchema = shapedObject({
  ...SidelineReplacementCommonForbiddenFields,
  type: z.literal('replacementEffect'),
  effectType: z.literal('placeTopDeckUnderInstead'),
  departureCauses: z.tuple([z.literal('opponentAbility')]),
  optional: z.literal(true),
  conditions: z.array(z.lazy(() => CardConditionSchema)).optional(),
});

const BattleLossDeckBottomActionSchema = shapedObject({
  ...SidelineReplacementCommonForbiddenFields,
  type: z.literal('replacementEffect'),
  effectType: z.literal('battleLossToDeckBottom'),
  conditions: z.array(z.lazy(() => CardConditionSchema)).optional(),
});

const BattleLossHandRewriteActionSchema = BattleLossDeckBottomActionSchema.extend({
  effectType: z.literal('battleLossHandToDeckBottom'),
  restrictions: z
    .lazy(() => CardRestrictionsSchema)
    .refine(
      (r) =>
        r.targetField === 'self' &&
        r.type === 'character' &&
        !!r.name &&
        !Array.isArray(r.name) &&
        Object.keys(r).every((key) => ['type', 'targetField', 'name'].includes(key)),
      'Battle hand-return changes require a single friendly character name pattern',
    ),
});

const DrawRedirectReplacementActionSchema = shapedObject({
  ...SidelineReplacementCommonForbiddenFields,
  type: z.literal('replacementEffect'),
  effectType: z.literal('drawRedirect'),
  conditions: z.array(z.lazy(() => CardConditionSchema)).optional(),
  duration: z.literal('turn').optional(),
});

type ReplacementEffectActionSchemaDependencies<TTriggerSubstitutionSchema extends z.ZodType> = {
  TriggerSubstitutionSchema: TTriggerSubstitutionSchema;
};

export function createReplacementEffectActionSchema<TTriggerSubstitutionSchema extends z.ZodType>({
  TriggerSubstitutionSchema,
}: ReplacementEffectActionSchemaDependencies<TTriggerSubstitutionSchema>) {
  const TargetReplacementActionSchema = shapedObject({
    ...CanonicalActionBaseShape,
    type: z.literal('chooseTarget'),
    target: NonCausalEffectTargetSchema.optional(),
    count: z.number().optional(),
    restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    targetGroups: z.array(TargetGroupSchema).optional(),
  });

  const TargetReplacementSchema = shapedObject({
    replace: TargetReplacementActionSchema,
    with: TargetReplacementActionSchema,
    replaceStrategy: z.enum(['firstMatchingAction']).optional(),
    branchMode: z.enum(['offerOriginalAndReplacement']).optional(),
  });

  const ActivationMatcherSchema = shapedObject({
    controller: z.enum(['self']).optional(),
    timing: AbilityTimingSchema.optional(),
    sourceRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  });

  const LegacyReplacementEffectActionSchema = shapedObject({
    ...CanonicalActionBaseShape,
    type: z.literal('replacementEffect'),
    effectType: z.enum(LEGACY_REPLACEMENT_EFFECT_TYPES),
    duration: EffectDurationSchema.optional(),
    oneShot: z.boolean().optional(),
    allowOwnAbility: z.boolean().optional(),
    destinationZone: ActionZonesSchema.optional(),
    departureDestinations: z.array(ActionZonesSchema).optional(),
    departureCauses: z.array(DepartureCauseSchema).optional(),
    consume: z.enum(['onReplacementUse', 'onReplacementTargetConfirmed']).optional(),
    restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    replacementRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    triggerSubstitution: TriggerSubstitutionSchema.optional(),
    activationMatcher: ActivationMatcherSchema.optional(),
    targetReplacement: TargetReplacementSchema.optional(),
    replacementCost: DepartureReplacementCostSchema.optional(),
  }).superRefine((action, ctx) => {
    if (!action.replacementCost) return;
    if (
      action.effectType !== 'sacrificeInstead' ||
      action.destinationZone ||
      action.replacementRestrictions
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['replacementCost'],
        message:
          'A paid sacrificeInstead keeps the protected card in place and uses its authored cost.',
      });
    }
  });

  return z.discriminatedUnion('effectType', [
    SidelineSourceReplacementActionSchema,
    SidelineRaidBaseReplacementActionSchema,
    RaidTopSidelineReplacementActionSchema,
    RaidTopReturnToHandReplacementActionSchema,
    UnderCardSidelineReplacementActionSchema,
    DefenderBattleLossReplacementActionSchema,
    PlaceTopDeckUnderInsteadSchema,
    BattleLossDeckBottomActionSchema,
    BattleLossHandRewriteActionSchema,
    LegacyReplacementEffectActionSchema,
    SidelineRaidTopReplacementActionSchema,
    DrawRedirectReplacementActionSchema,
    MoveToEnergyInsteadSchema,
  ]);
}

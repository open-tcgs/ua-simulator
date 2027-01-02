import { ChoiceCountShape, validChoiceCount, validChooserOverride } from '../abilities/choiceCount';
import { isSourceRaidPolicy } from '../abilities/sourceRaidPolicy';
import { z } from 'zod';
import { CardExistsConditionSchema } from '../rules/conditions/field/cardExists';
import { ZonesSchema } from '../primitives';
import { CardTypeSchema } from '../card/properties';
import { RevealedRequiredEnergySchema } from '../abilities/revealedRequiredEnergy';
import { ReadyRestrictionSchema } from '../abilities/readyRestriction';
import { createCanonicalEffectActionSchema } from './canonicalSchema';

type ActionAbilitySchemaDependencies<
  TAbilityCostSchema extends z.ZodType,
  TAbilityTimingSchema extends z.ZodType,
  TCardConditionSchema extends z.ZodType,
  TCardRestrictionsSchema extends z.ZodType,
  TCombatRestrictionSchema extends z.ZodType,
  TEffectDurationSchema extends z.ZodType,
  TProtectionRuleSchema extends z.ZodType,
  TTopDeckActionSchema extends z.ZodType,
  TTriggerTypeSchema extends z.ZodType,
> = {
  AbilityCostSchema: TAbilityCostSchema;
  AbilityTimingSchema: TAbilityTimingSchema;
  CardConditionSchema: TCardConditionSchema;
  CardRestrictionsSchema: TCardRestrictionsSchema;
  CombatRestrictionSchema: TCombatRestrictionSchema;
  EffectDurationSchema: TEffectDurationSchema;
  ProtectionRuleSchema: TProtectionRuleSchema;
  TopDeckActionSchema: TTopDeckActionSchema;
  TriggerTypeSchema: TTriggerTypeSchema;
};

export function hasNamedTurnLimitTargetChoice(
  ability: { namedTurnLimit?: unknown; namedOPT?: unknown; cost?: unknown; choices?: unknown },
  first: unknown,
): boolean {
  if (ability.namedOPT || ability.cost || ability.choices) return false;
  if (!first || typeof first !== 'object' || !('target' in first)) return false;
  return (
    first.target === 'choice' && (!('isInteractive' in first) || first.isInteractive !== false)
  );
}

export function createActionAbilitySchemas<
  TAbilityCostSchema extends z.ZodType,
  TAbilityTimingSchema extends z.ZodType,
  TCardConditionSchema extends z.ZodType,
  TCardRestrictionsSchema extends z.ZodType,
  TCombatRestrictionSchema extends z.ZodType,
  TEffectDurationSchema extends z.ZodType,
  TProtectionRuleSchema extends z.ZodType,
  TTopDeckActionSchema extends z.ZodType,
  TTriggerTypeSchema extends z.ZodType,
>({
  AbilityCostSchema,
  AbilityTimingSchema,
  CardConditionSchema,
  CardRestrictionsSchema,
  CombatRestrictionSchema,
  EffectDurationSchema,
  ProtectionRuleSchema,
  TopDeckActionSchema,
  TriggerTypeSchema,
}: ActionAbilitySchemaDependencies<
  TAbilityCostSchema,
  TAbilityTimingSchema,
  TCardConditionSchema,
  TCardRestrictionsSchema,
  TCombatRestrictionSchema,
  TEffectDurationSchema,
  TProtectionRuleSchema,
  TTopDeckActionSchema,
  TTriggerTypeSchema
>) {
  const TriggerSubstitutionSchema = z
    .object({
      from: z.array(TriggerTypeSchema),
      to: TriggerTypeSchema,
      replacementAbility: z
        .object({
          description: z.string().optional(),
          cost: AbilityCostSchema.optional(),
          get actions(): z.ZodLazy<z.ZodArray<typeof EffectActionSchema>> {
            return z.lazy(() => z.array(EffectActionSchema));
          },
        })
        .strict()
        .optional(),
      get injectActions(): z.ZodOptional<z.ZodLazy<z.ZodArray<typeof EffectActionSchema>>> {
        return z.lazy(() => z.array(EffectActionSchema)).optional();
      },
    })
    .strict();

  const CardChoiceSchema = z
    .object({
      id: z.string(),
      description: z.string(),
      cost: AbilityCostSchema.optional(),
      conditions: z.array(CardConditionSchema).optional(),
      choicePlayer: z.enum(['self', 'opponent']).optional(),
      get actions(): z.ZodLazy<z.ZodArray<typeof EffectActionSchema>> {
        return z.lazy(() => z.array(EffectActionSchema));
      },
      get choices(): z.ZodOptional<z.ZodLazy<z.ZodArray<typeof CardChoiceSchema>>> {
        return z.lazy(() => z.array(CardChoiceSchema)).optional();
      },
      get noValidChoiceContinuation(): z.ZodOptional<z.ZodLazy<typeof CardChoiceSchema>> {
        return z.lazy(() => CardChoiceSchema).optional();
      },
      oncePerTurn: z.boolean().optional(),
      namedOPTsToMark: z.array(z.string()).optional(),
      requireLegalFirstTarget: z.literal(true).optional(),
    })
    .strict();

  const CountContributionSchema = z
    .object({
      amount: z.number().int().positive(),
      restrictions: CardRestrictionsSchema,
    })
    .strict()
    .refine((value) => !!(value as { restrictions: { affinity?: string } }).restrictions.affinity, {
      message: 'countContribution requires an affinity restriction',
      path: ['restrictions', 'affinity'],
    });

  const BlockingRequirementSchema = z.discriminatedUnion('bp', [
    z.object({ bp: z.literal('higherThanAttacker') }).strict(),
    z.object({ bp: z.literal('atMost'), value: z.int().nonnegative() }).strict(),
  ]);

  const PASSIVE_ABILITY_TIMINGS = new Set([
    'continuous',
    'passive',
    'duringYourTurn',
    'duringOpponentsTurn',
  ]);

  function checkPassiveCombatRestrictionActions(
    ability: Record<string, unknown>,
    ctx: {
      issues: {
        push: (issue: {
          code: 'custom';
          message: string;
          path: (string | number)[];
          input: unknown;
        }) => void;
      };
    },
  ) {
    const timing = typeof ability.timing === 'string' ? ability.timing : undefined;
    const isPassive =
      (timing !== undefined && PASSIVE_ABILITY_TIMINGS.has(timing)) || ability.passive === true;
    if (!isPassive || !Array.isArray(ability.actions)) return;
    ability.actions.forEach((action, index) => {
      if (!action || typeof action !== 'object') return;
      const type = (action as { type?: unknown }).type;
      if (type === 'preventAttacking' || type === 'preventBlocking') {
        const replacement = type === 'preventAttacking' ? 'cannotAttack' : 'cannotBlock';
        ctx.issues.push({
          code: 'custom',
          message: `Continuous/passive abilities cannot use ${type}; use replacementEffect with effectType "${replacement}" instead`,
          path: ['actions', index, 'type'],
          input: action,
        });
      }
    });
  }

  const GrantedAbilityValueSchema = z
    .object({
      id: z.string(),
      timing: z.union([AbilityTimingSchema, z.literal('passive')]),
      duration: EffectDurationSchema.optional(),
      description: z.string().optional(),
      conditions: z.array(CardConditionSchema).optional(),
      triggerZones: z.array(ZonesSchema).optional(),
      get actions(): z.ZodOptional<z.ZodLazy<z.ZodArray<typeof EffectActionSchema>>> {
        return z.lazy(() => z.array(EffectActionSchema)).optional();
      },
      protection: z.array(ProtectionRuleSchema).optional(),
      combatRestrictions: z.array(CombatRestrictionSchema).optional(),
      blockingRequirement: BlockingRequirementSchema.optional(),
    })
    .strict()
    .check(
      z.check<unknown>((ctx) => {
        const ability = ctx.value;
        if (!ability || typeof ability !== 'object') return;
        if ('blockingRequirement' in ability && ability.blockingRequirement) {
          const timing = 'timing' in ability ? ability.timing : undefined;
          if (timing !== 'continuous') {
            ctx.issues.push({
              code: 'custom',
              message: 'blockingRequirement requires continuous timing',
              path: ['timing'],
              input: ability,
            });
          }
        }
        checkPassiveCombatRestrictionActions(ability as Record<string, unknown>, ctx);
      }),
    );

  const CardAbilitySchema = z
    .object({
      id: z.string(),
      timing: AbilityTimingSchema,
      duration: EffectDurationSchema.optional(),
      oncePerTurn: z.boolean().optional(),
      namedOPT: z.string().optional(),
      namedTurnLimit: z
        .strictObject({
          key: z.string().min(1),
          maxUses: z.int().positive(),
          commit: z.literal('firstTargetSelection'),
        })
        .optional(),
      /** Abilities sharing this key resolve at most once per trigger event. */
      triggerDeduplicationKey: z.string().min(1).optional(),
      triggerType: TriggerTypeSchema.optional(),
      raidPolicy: z.literal('mandatoryIfAble').optional(),
      description: z.string().optional(),
      conditions: z.array(CardConditionSchema).optional(),
      minChoices: ChoiceCountShape.minChoices,
      maxChoices: ChoiceCountShape.maxChoices,
      choiceCountUpgrade: ChoiceCountShape.choiceCountUpgrade,
      chooseAllIf: z.array(CardConditionSchema).optional(),
      cost: AbilityCostSchema.optional(),
      optional: z.boolean().optional(),
      confirmOptionalBeforeActions: z.literal(true).optional(),
      optionalFallback: z
        .lazy(() =>
          CardChoiceSchema.pick({
            description: true,
            conditions: true,
            actions: true,
          }),
        )
        .optional(),
      passive: z.boolean().optional(),
      suppressTriggerTypesOnDamage: z.array(TriggerTypeSchema).optional(),
      triggerZones: z.array(ZonesSchema).optional(),
      get actions(): z.ZodLazy<z.ZodArray<typeof EffectActionSchema>> {
        return z.lazy(() => z.array(EffectActionSchema));
      },
      resolveActionsBeforeChoice: z.boolean().optional(),
      selfChoosesIf: z
        .strictObject({ conditions: z.array(z.lazy(() => CardExistsConditionSchema)).min(1) })
        .optional(),
      requireLegalOpeningTarget: z.literal(true).optional(),
      choices: z.array(CardChoiceSchema).optional(),
      noValidChoiceContinuation: CardChoiceSchema.optional(),
      protection: z.array(ProtectionRuleSchema).optional(),
      countContribution: CountContributionSchema.optional(),
      combatRestrictions: z.array(CombatRestrictionSchema).min(1).optional(),
      blockingRequirement: BlockingRequirementSchema.optional(),
      readyRestriction: ReadyRestrictionSchema.optional(),
      optionalReadyAtEndPhase: z.literal(true).optional(),
      opponentMustAttackIfAble: z.literal(true).optional(),
      snipeTargetRestrictions: CardRestrictionsSchema.optional(),
      damageReplacement: z
        .object({
          minimum: z.literal(2),
          replacementCount: z.literal(1),
          optional: z.literal(true),
        })
        .strict()
        .optional(),
      revealedRequiredEnergy: RevealedRequiredEnergySchema.optional(),
      treatAsNoTrigger: z
        .object({ zones: z.array(z.enum(['hand', 'deck'])).min(1) })
        .strict()
        .optional(),
      virtualZoneCountBonus: z
        .object({
          targetZone: z.literal('sidelined'),
          countedType: z.literal('event'),
          amount: z.number().int().positive(),
          stackingKey: z.string().min(1),
        })
        .strict()
        .optional(),
      playPermission: z
        .object({
          originZone: z.literal('removal'),
          restrictions: CardRestrictionsSchema,
        })
        .strict()
        .optional(),
      revealedReference: z
        .object({
          sourceZone: z.literal('hand'),
          effectiveType: CardTypeSchema,
          baseBp: z.number().nonnegative(),
        })
        .strict()
        .optional(),
      departureReplacement: z
        .discriminatedUnion('destinationZone', [
          z.strictObject({
            destinationZone: z.literal('hand'),
            excludedDestinations: z.array(z.literal('hand')),
            sourceOwner: z.literal('opponent'),
          }),
          z.strictObject({
            destinationZone: z.literal('removal'),
            optional: z.literal(true),
            allySideline: z
              .strictObject({
                affinity: z.string().trim().min(1),
                excludeName: z.string().trim().min(1),
                includeRaidBase: z.literal(true),
              })
              .optional(),
          }),
        ])
        .optional(),
      bpReferenceModifier: z
        .object({
          amount: z.number(),
          optional: z.boolean().optional(),
          referenceRestrictions: CardRestrictionsSchema,
        })
        .strict()
        .optional(),
      nameReplacement: z
        .object({
          name: z.string().trim().min(1),
          /** Applies from the card's printed base definition in every zone. */
          intrinsic: z.boolean().optional(),
        })
        .strict()
        .optional(),
      /**
       * Conditional additional card name. While the continuous ability is live the
       * card keeps its printed name and is also treated as this name.
       */
      conditionalAlias: z
        .object({
          name: z.string().trim().min(1),
          /** Applies from the card's printed base definition in every zone. */
          intrinsic: z.boolean().optional(),
        })
        .strict()
        .optional(),
      /** Allows a matching field effect to change how many options are selected. */
      allowChoiceSelectionOverride: z.boolean().optional(),
    })
    .strict()
    .check(
      z.check<unknown>((ctx) => {
        const ability = ctx.value;
        if (!ability || typeof ability !== 'object') return;
        if (!validChooserOverride(ability)) {
          ctx.issues.push({
            code: 'custom',
            message: 'A chooser override requires at least two opponent-controlled choices.',
            path: ['selfChoosesIf'],
            input: ability,
          });
        }
        if (!validChoiceCount(ability)) {
          ctx.issues.push({
            code: 'custom',
            message:
              'An optional menu requires distinct choices and a matching pre-choice hand payment for its upgrade.',
            path: ['choices'],
            input: ability,
          });
        }
        const timing = 'timing' in ability ? ability.timing : undefined;
        const isOptional = 'optional' in ability && ability.optional === true;
        const hasFallback = 'optionalFallback' in ability && ability.optionalFallback;
        const hasExplicitConfirm =
          'confirmOptionalBeforeActions' in ability && ability.confirmOptionalBeforeActions;
        const isCostFreeTrigger =
          (timing === 'onAttackEnd' || timing === 'whenRaidedOn' || timing === 'onSidelined') &&
          !('cost' in ability && ability.cost);
        if (hasFallback && (!isOptional || timing !== 'onPlayed')) {
          ctx.issues.push({
            code: 'custom',
            message: 'Optional fallback requires an optional on-play ability',
            path: ['optionalFallback'],
            input: ability,
          });
        }
        if (
          hasExplicitConfirm &&
          (!isOptional || (timing !== 'onPlayed' && timing !== 'onAttack' && !isCostFreeTrigger))
        ) {
          ctx.issues.push({
            code: 'custom',
            message:
              'Explicit confirmation requires an optional on-play or on-attack ability or a cost-free optional onAttackEnd, whenRaidedOn, or onSidelined ability',
            path: ['confirmOptionalBeforeActions'],
            input: ability,
          });
        }
        if ('namedTurnLimit' in ability && ability.namedTurnLimit) {
          const first =
            'actions' in ability && Array.isArray(ability.actions) ? ability.actions[0] : undefined;
          if (!hasNamedTurnLimitTargetChoice(ability, first)) {
            ctx.issues.push({
              code: 'custom',
              message:
                'A named turn limit requires a first target choice without a separate cost or branch.',
              path: ['namedTurnLimit'],
              input: ability,
            });
          }
        }
        if ('treatAsNoTrigger' in ability && ability.treatAsNoTrigger) {
          const unsupported = ['actions', 'conditions', 'choices', 'cost', 'optional'].some(
            (key) => {
              const value = (ability as Record<string, unknown>)[key];
              return Array.isArray(value) ? value.length > 0 : !!value;
            },
          );
          if (timing !== 'continuous' || unsupported) {
            ctx.issues.push({
              code: 'custom',
              message: 'Trigger identity requires an unconditional continuous declaration',
              path: ['treatAsNoTrigger'],
              input: ability,
            });
          }
        }
        const hasModifier =
          ('opponentMustAttackIfAble' in ability && !!ability.opponentMustAttackIfAble) ||
          ('snipeTargetRestrictions' in ability && !!ability.snipeTargetRestrictions) ||
          ('virtualZoneCountBonus' in ability && !!ability.virtualZoneCountBonus) ||
          ('playPermission' in ability && !!ability.playPermission) ||
          ('readyRestriction' in ability && !!ability.readyRestriction) ||
          ('revealedRequiredEnergy' in ability && !!ability.revealedRequiredEnergy) ||
          ('combatRestrictions' in ability && !!ability.combatRestrictions) ||
          ('blockingRequirement' in ability && !!ability.blockingRequirement) ||
          ('nameReplacement' in ability && !!ability.nameReplacement) ||
          ('conditionalAlias' in ability && !!ability.conditionalAlias) ||
          ('optionalReadyAtEndPhase' in ability && !!ability.optionalReadyAtEndPhase) ||
          ('damageReplacement' in ability && !!ability.damageReplacement);
        const continuous = 'timing' in ability && ability.timing === 'continuous';
        if (hasModifier && !continuous) {
          ctx.issues.push({
            code: 'custom',
            message: 'Passive metadata requires continuous timing',
            path: ['timing'],
            input: ability,
          });
        }

        const nameReplacement =
          'nameReplacement' in ability &&
          typeof ability.nameReplacement === 'object' &&
          ability.nameReplacement !== null
            ? ability.nameReplacement
            : undefined;
        const intrinsicNameReplacement =
          nameReplacement && 'intrinsic' in nameReplacement && nameReplacement.intrinsic === true;
        if (
          intrinsicNameReplacement &&
          'actions' in ability &&
          Array.isArray(ability.actions) &&
          ability.actions.length > 0
        ) {
          ctx.issues.push({
            code: 'custom',
            message: 'Intrinsic nameReplacement abilities must not execute actions',
            path: ['actions'],
            input: ability,
          });
        }

        const conditionalAlias =
          'conditionalAlias' in ability &&
          typeof ability.conditionalAlias === 'object' &&
          ability.conditionalAlias !== null
            ? ability.conditionalAlias
            : undefined;
        const intrinsicConditionalAlias =
          conditionalAlias &&
          'intrinsic' in conditionalAlias &&
          conditionalAlias.intrinsic === true;
        if (
          intrinsicConditionalAlias &&
          'actions' in ability &&
          Array.isArray(ability.actions) &&
          ability.actions.length > 0
        ) {
          ctx.issues.push({
            code: 'custom',
            message: 'Intrinsic conditionalAlias abilities must not execute actions',
            path: ['actions'],
            input: ability,
          });
        }

        if ('raidPolicy' in ability && ability.raidPolicy !== undefined) {
          const timing = 'timing' in ability ? ability.timing : undefined;
          const triggerType = 'triggerType' in ability ? ability.triggerType : undefined;
          const actions =
            'actions' in ability && Array.isArray(ability.actions) ? ability.actions : [];
          const sourcePolicy = isSourceRaidPolicy(ability);
          if (!sourcePolicy && (timing !== 'onTrigger' || triggerType !== 'raid')) {
            ctx.issues.push({
              code: 'custom',
              message: 'raidPolicy requires a reveal-source ability or a resolved Raid trigger',
              path: ['raidPolicy'],
              input: ability,
            });
          }
          if (
            sourcePolicy
              ? actions.length !== 0
              : !actions.some(
                  (action) => action && typeof action === 'object' && action.type === 'raid',
                )
          ) {
            ctx.issues.push({
              code: 'custom',
              message: sourcePolicy
                ? 'A reveal-source raidPolicy must not execute actions'
                : 'raidPolicy requires a Raid action',
              path: ['actions'],
              input: ability,
            });
          }
        }
        checkPassiveCombatRestrictionActions(ability as Record<string, unknown>, ctx);
      }),
    );

  const CanonicalEffectActionSchema = createCanonicalEffectActionSchema({
    CardAbilitySchema,
    GrantedAbilityValueSchema,
    TriggerSubstitutionSchema,
    AbilityTimingSchema,
  });

  const EffectActionSchema = z.union([
    z.lazy(() => TopDeckActionSchema),
    CanonicalEffectActionSchema,
  ]);

  return {
    TriggerSubstitutionSchema,
    CardChoiceSchema,
    GrantedAbilityValueSchema,
    CardAbilitySchema,
    CanonicalEffectActionSchema,
    EffectActionSchema,
  };
}

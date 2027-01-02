import { z } from 'zod';
import { CardConditionSchema } from '../rules/conditions';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { ActionZonesSchema, OperatorSchema, ZonesSchema } from '../primitives';
import { AggregateCardRestrictionsSchema, AggregateCountSourceSchema } from '../abilities/counts';
import { CardLanguageSchema, IntrinsicColorIdentitySchema } from './properties';
import { ZoneChangeCauseMatchSchema } from '../primitives';
import type { RecursiveCardNode } from './types';
import { validateNameReplacementCount } from './nameReplacement';
import { validateRaidTargetPermissionRestrictions } from './raidTargetPermissionRestrictions';
import { HandToSidelineRequiredEnergySchema } from './handToSidelineRequiredEnergy';
import { createCardRuntimeSchemas } from './runtimeSchema';

export const RaidKeywordSchema = z.object({
  name: z.literal('raid'),
  value: z.number(),
  baseValue: z.number().optional(),
  actionIndex: z.number().optional(),
  destinationZoneAfterPlay: ActionZonesSchema.optional(),
  steppedRaidTargets: z.array(z.string()).optional(),
  onlySteppedRaid: z.boolean().optional(),
  steppedRaidTargetNotRaidedThisTurn: z.boolean().optional(),
  raidPrerequisites: z.array(z.lazy(() => CardConditionSchema)).optional(),
});

export type RaidKeyword = z.infer<typeof RaidKeywordSchema>;

type CardSchemaDependencies<
  TAbilityTimingSchema extends z.ZodTypeAny,
  TCardAbilitySchema extends z.ZodTypeAny,
  TCardColorSchema extends z.ZodTypeAny,
  TCardRaritySchema extends z.ZodTypeAny,
  TCardTypeSchema extends z.ZodTypeAny,
  TCombatRestrictionSchema extends z.ZodTypeAny,
  TPartialKeywordSchema extends z.ZodTypeAny,
  TPlayRestrictionSchema extends z.ZodTypeAny,
> = {
  AbilityTimingSchema: TAbilityTimingSchema;
  CardAbilitySchema: TCardAbilitySchema;
  CardColorSchema: TCardColorSchema;
  CardRaritySchema: TCardRaritySchema;
  CardTypeSchema: TCardTypeSchema;
  CombatRestrictionSchema: TCombatRestrictionSchema;
  PartialKeywordSchema: TPartialKeywordSchema;
  PlayRestrictionSchema: TPlayRestrictionSchema;
};

export function createCardSchemas<
  TAbilityTimingSchema extends z.ZodTypeAny,
  TCardAbilitySchema extends z.ZodTypeAny,
  TCardColorSchema extends z.ZodTypeAny,
  TCardRaritySchema extends z.ZodTypeAny,
  TCardTypeSchema extends z.ZodTypeAny,
  TCombatRestrictionSchema extends z.ZodTypeAny,
  TPartialKeywordSchema extends z.ZodTypeAny,
  TPlayRestrictionSchema extends z.ZodTypeAny,
>({
  AbilityTimingSchema,
  CardAbilitySchema,
  CardColorSchema,
  CardRaritySchema,
  CardTypeSchema,
  CombatRestrictionSchema,
  PartialKeywordSchema,
  PlayRestrictionSchema,
}: CardSchemaDependencies<
  TAbilityTimingSchema,
  TCardAbilitySchema,
  TCardColorSchema,
  TCardRaritySchema,
  TCardTypeSchema,
  TCombatRestrictionSchema,
  TPartialKeywordSchema,
  TPlayRestrictionSchema
>) {
  const {
    CardInstanceRuntimeFieldsSchema,
    CardInstantiationFieldsSchema,
    CardInstantiationInputSchema,
  } = createCardRuntimeSchemas({ CardAbilitySchema, AbilityTimingSchema, PartialKeywordSchema });
  const runtime = CardInstanceRuntimeFieldsSchema.shape;

  const RuntimeRuleModifiersSchema = z
    .object({
      maxHandSize: z
        .object({
          value: z.number().int().positive(),
          scope: z.literal('controller'),
          activeZones: z.array(z.enum(['frontLine', 'energyLine'])).nonempty(),
        })
        .strict()
        .optional(),
    })
    .strict();

  const SelectedPrePlayCardsCountSourceSchema = z
    .object({
      source: z.literal('selectedPrePlayCards'),
      restrictions: z.lazy(() => AggregateCardRestrictionsSchema).optional(),
    })
    .strict();

  const PrePlayRevealSelectionSchema = z
    .object({
      restrictions: CardRestrictionsSchema,
      minSelection: z.number().int().nonnegative().optional(),
      maxSelection: z.number().int().nonnegative().optional(),
      excludeSource: z.boolean().optional(),
      apCostModifiers: z
        .array(
          z
            .object({
              count: z
                .object({
                  operator: OperatorSchema,
                  value: z.number().int().nonnegative(),
                  sources: z
                    .array(
                      z.union([SelectedPrePlayCardsCountSourceSchema, AggregateCountSourceSchema]),
                    )
                    .min(1),
                })
                .strict(),
              reduction: z
                .object({
                  ap: z.number().optional(),
                })
                .strict(),
            })
            .strict(),
        )
        .optional(),
    })
    .strict();

  const MovementReplacementRuleSchema = z
    .object({
      id: z.string(),
      effectType: z.enum(['selfSidelineToRemoval', 'selfRemovalToSideline']),
      appliesTo: z.literal('self'),
      fromZones: z
        .array(z.union([ZonesSchema, z.literal('any')]))
        .nonempty()
        .optional(),
      wouldMoveTo: ActionZonesSchema,
      moveInsteadTo: ActionZonesSchema,
      exclude: z
        .array(
          z
            .object({
              sourceZone: z
                .union([ZonesSchema, z.literal('resolution'), z.literal('revealed')])
                .optional(),
              playMode: z.enum(['normal', 'effect']).optional(),
              cause: ZoneChangeCauseMatchSchema.optional(),
            })
            .strict(),
        )
        .optional(),
    })
    .strict();

  const BaseCardDefinitionSchema = z.object({
    requiredEnergy: z.number(),
    apCost: z.number(),
    /** Additional AP value for deck restrictions only. Payment still uses apCost. */
    alternateDeckApCost: z.number().int().nonnegative().optional(),
    name: z.string(),
    affinities: z.string(),
    rarity: CardRaritySchema,
    color: CardColorSchema,
    intrinsicColorIdentity: IntrinsicColorIdentitySchema.optional(),
    alternateRequiredEnergy: z
      .array(
        z
          .object({
            zones: z.union([z.array(z.literal('deck')), z.literal('all')]),
            requiredEnergy: z.number(),
            color: CardColorSchema,
          })
          .strict(),
      )
      .optional(),
    handToSidelineRequiredEnergy: HandToSidelineRequiredEnergySchema.optional(),
    prePlayTargetSelection: z
      .object({
        restrictions: CardRestrictionsSchema,
        apCostModifiers: z
          .array(
            z
              .object({
                restrictions: CardRestrictionsSchema,
                reduction: z
                  .object({
                    ap: z.number().optional(),
                  })
                  .strict(),
              })
              .strict(),
          )
          .optional(),
      })
      .strict()
      .optional(),
    prePlayRevealSelection: PrePlayRevealSelectionSchema.optional(),
    power: z.number().nullable(),
    damage: z.number().nullable(),
    energyGeneration: z.number(),
    restForDuration: runtime.restForDuration,
    type: CardTypeSchema,
    canMoveToFrontLine: z.boolean(),
    prohibitedFieldEntryZones: z
      .array(z.enum(['frontLine', 'energyLine']))
      .nonempty()
      .optional(),
    intrinsicMovementRestriction: z
      .union([
        z.strictObject({
          onlyByControllerAbility: z.literal(true),
          destinationZone: z.enum(['frontLine', 'energyLine']).optional(),
        }),
        z.strictObject({
          onlyBySourceAbility: z.literal(true),
          destinationZone: z.enum(['frontLine', 'energyLine']).optional(),
        }),
      ])
      .optional(),
    intrinsicReadyRestriction: z
      .object({ onlyByControllerAbility: z.literal(true) })
      .strict()
      .optional(),
    playRestrictions: z.array(PlayRestrictionSchema).optional(),
    fieldPlayRestrictions: z.array(CardRestrictionsSchema).optional(),
    limitOverflowDestination: z.literal('sidelined').optional(),
    movementReplacementRules: z.array(MovementReplacementRuleSchema).optional(),
    description: z.string().optional(),
    abilities: z.array(CardAbilitySchema).default([]),
    keywords: PartialKeywordSchema,
    tempKeywords: runtime.tempKeywords.optional(),
    tempBP: runtime.tempBP.optional(),
    tempBPEffects: runtime.tempBPEffects,
    isRaided: runtime.isRaided,
    raidTargets: z.array(z.string()).default([]),
    steppedRaidTargets: z.array(z.string()).optional(),
    raidTargetRestrictions: z.array(CardRestrictionsSchema).optional(),
    raidedCard: runtime.raidedCard,
    aliases: z.array(z.string()).optional(),
    treatedAsNames: z.array(z.string().trim().min(1)).min(1).optional(),
    alternateCardNumbers: z.array(z.string()).optional(),
    ruleModifiers: RuntimeRuleModifiersSchema.optional(),
    abilitiesSuppressed: runtime.abilitiesSuppressed,
    suppressedTimings: runtime.suppressedTimings,
    suppressionEffects: runtime.suppressionEffects,
    cardNumber: runtime.cardNumber,
    language: CardLanguageSchema.optional(),
    series: z.string().optional(),
    verified: z.boolean().optional(),
    parsingSource: z.enum(['regex', 'grammar', 'ai', 'manual']).optional(),
    auditLog: z.array(z.string()).optional(),
    imageSrc: z.string().optional(),
    gameCardId: runtime.gameCardId.optional(),
    tempEnergyGeneration: runtime.tempEnergyGeneration,
    tempAbilities: runtime.tempAbilities,
    combatRestrictions: z.array(CombatRestrictionSchema).optional(),
    allowMixedEnergyFromHand: z.boolean().optional(),
  });

  type BaseCardDefinition = z.infer<typeof BaseCardDefinitionSchema>;
  type CardDefinition = RecursiveCardNode<BaseCardDefinition>;
  const CardDefinitionSchema: z.ZodType<CardDefinition> = BaseCardDefinitionSchema.extend({
    cardsUnder: z.lazy(() => CardDefinitionSchema.array()).default([]),
  })
    .strict()
    .superRefine(validateNameReplacementCount)
    .superRefine(validateRaidTargetPermissionRestrictions) as z.ZodType<CardDefinition>;

  type CardInstance = RecursiveCardNode<z.infer<typeof CardInstanceRuntimeFieldsSchema>>;
  const CardInstanceSchema: z.ZodType<CardInstance> = CardInstanceRuntimeFieldsSchema.extend({
    cardsUnder: z.lazy(() => CardInstanceSchema.array()).optional(),
  }).strict() as z.ZodType<CardInstance>;

  // Compatibility for full instances produced before native storage.
  const LegacyFields = BaseCardDefinitionSchema.extend(runtime);
  type LegacyCard = RecursiveCardNode<z.infer<typeof LegacyFields>>;
  const LegacyCardInstanceSchema: z.ZodType<LegacyCard> = LegacyFields.extend({
    cardsUnder: z.lazy(() => LegacyCardInstanceSchema.array()).optional(),
  }).strict() as z.ZodType<LegacyCard>;

  const baseDefinition = BaseCardDefinitionSchema.superRefine(validateNameReplacementCount).superRefine(
    validateRaidTargetPermissionRestrictions,
  );
  return {
    BaseCardDefinitionSchema: baseDefinition,
    BaseCardSchema: baseDefinition,
    CardDefinitionSchema,
    CardsUnderDefinitionSchema: CardDefinitionSchema,
    CardSchema: CardDefinitionSchema,
    CardInstanceRuntimeFieldsSchema,
    CardInstantiationFieldsSchema,
    CardInstantiationInputSchema,
    CardInstanceSchema,
    LegacyCardInstanceSchema,
  };
}

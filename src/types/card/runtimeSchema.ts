import { z } from 'zod';
import { AbilitySuppressionEffectSchema } from './suppression';
import { CardVisibilitySchema } from './visibility';

/**
 * Own the mutable card fields here. The definition schema still accepts the
 * legacy initialization fields, using these same validators.
 */
export function createCardRuntimeSchemas<
  TCardAbilitySchema extends z.ZodTypeAny,
  TAbilityTimingSchema extends z.ZodTypeAny,
  TPartialKeywordSchema extends z.ZodTypeAny,
>({
  CardAbilitySchema,
  AbilityTimingSchema,
  PartialKeywordSchema,
}: {
  CardAbilitySchema: TCardAbilitySchema;
  AbilityTimingSchema: TAbilityTimingSchema;
  PartialKeywordSchema: TPartialKeywordSchema;
}) {
  const CardInstanceRuntimeFieldsSchema = z.object({
    gameCardId: z.string(),
    cardNumber: z.string(),
    visibility: CardVisibilitySchema.optional(),
    privateWindowHandEntry: z.literal(true).optional(),
    drawnThisTurn: z.boolean().optional(),
    tempKeywords: PartialKeywordSchema,
    tempBP: z.number(),
    tempBPEffects: z
      .array(
        z.object({
          amount: z.number(),
          duration: z.literal('untilStartOfNextTurn'),
          sourcePlayerId: z.string().optional(),
        }),
      )
      .optional(),
    // Player views collapse permanent modifiers without disclosing their sources.
    projectedPermanentEnergy: z.number().optional(),
    tempEnergyGeneration: z.number().optional(),
    tempAbilities: z.array(CardAbilitySchema).optional(),
    suppressionEffects: z.array(AbilitySuppressionEffectSchema).optional(),
    restForDuration: z.number(),
    isRaided: z.boolean().optional(),
    raidedCard: z.string().optional(),
    abilitiesSuppressed: z.boolean().optional(),
    suppressedTimings: z.array(AbilityTimingSchema).optional(),
  });

  // The generic instantiator supplies this overlay. The remaining runtime
  // fields are inherited from the input, just as before.
  const CardInstantiationFieldsSchema = CardInstanceRuntimeFieldsSchema.pick({
    gameCardId: true,
    visibility: true,
    privateWindowHandEntry: true,
    drawnThisTurn: true,
    tempKeywords: true,
    tempBP: true,
    tempBPEffects: true,
    tempEnergyGeneration: true,
    tempAbilities: true,
    suppressionEffects: true,
  });

  const CardInstantiationInputSchema = CardInstantiationFieldsSchema.omit({
    gameCardId: true,
    visibility: true,
    privateWindowHandEntry: true,
    drawnThisTurn: true,
  })
    .partial()
    .extend({ abilities: z.array(CardAbilitySchema).optional() });

  return {
    CardInstanceRuntimeFieldsSchema,
    CardInstantiationFieldsSchema,
    CardInstantiationInputSchema,
  };
}

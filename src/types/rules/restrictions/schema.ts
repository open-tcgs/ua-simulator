import z from 'zod';
import { createSelectionStatSumMaxSchema } from './selectionStatSumMax';
import { selectionStatSumMinRestrictionShape } from './selectionStatSumMin';
import type { RecursiveCardRestrictions } from './types';
import { colorRestrictionShape } from './color';
import { apMinRestrictionShape } from './apMin';
import { apMaxRestrictionShape } from './apMax';
import { energyMaxRestrictionShape } from './energyMax';
import { typeRestrictionShape } from './type';
import { bpMinRestrictionShape } from './bpMin';
import { nameRestrictionShape } from './name';
import { maxSelectionRestrictionShape } from './maxSelection';
import { minSelectionRestrictionShape } from './minSelection';
import { allowedSelectionCountsRestrictionShape } from './allowedSelectionCounts';
import { zonesRestrictionShape } from './zones';
import { hasTriggerTypeRestrictionShape } from './hasTriggerType';
import { excludeTriggerTypesRestrictionShape } from './excludeTriggerTypes';
import { hasAnyTriggerRestrictionShape } from './hasAnyTrigger';
import { hasPrintedAbilityTimingRestrictionShape } from './hasPrintedAbilityTiming';
import { hasEffectiveKeywordRestrictionShape } from './hasEffectiveKeyword';
import { onlyTurnPlayedRestrictionShape } from './onlyTurnPlayed';
import { excludeSourceRestrictionShape } from './excludeSource';
import { isSourceRestrictionShape } from './isSource';
import { bpMaxRestrictionShape } from './bpMax';
import { excludeRaidRestrictionShape } from './excludeRaid';
import { hasRaidRestrictionShape } from './hasRaid';
import { affinityRestrictionShape } from './affinity';
import { notAffinityRestrictionShape } from './notAffinity';
import { excludeNameRestrictionShape } from './excludeName';
import { energyMinRestrictionShape } from './energyMin';
import { baseRequiredEnergyMinRestrictionShape } from './baseRequiredEnergyMin';
import { baseRequiredEnergyMaxRestrictionShape } from './baseRequiredEnergyMax';
import { sourceTypeRestrictionShape } from './sourceType';
import { uniquePropertyRestrictionShape } from './uniqueProperty';
import { matchesRaidSourceRestrictionShape } from './matchesRaidSource';
import { savedResultKeyRestrictionShape } from './savedResultKey';
import { dynamicBpMaxRestrictionShape } from './dynamicBpMax';
import { targetFieldRestrictionShape } from './targetField';
import { createAnyOfRestrictionShape } from './anyOf';
import { hasAttackedThisTurnRestrictionShape } from './hasAttackedThisTurn';
import { currentAttackerRestrictionShape } from './currentAttacker';
import { isRestingRestrictionShape } from './isResting';
import { cardIdRestrictionShape } from './cardId';
import { cardNumberRestrictionShape } from './cardNumber';
import { energyGenerationMaxRestrictionShape } from './energyGenerationMax';
import { hasAnyAffinityRestrictionShape } from './hasAnyAffinity';
import { ActionRestrictionSchema } from './hasActionRestriction';
import { sameLineRestrictionShape } from './sameLine';
import { notNamedOnFieldRestrictionShape } from './notNamedOnField';
import { movedThisTurnRestrictionShape } from './movedThisTurn';
import { restedThisTurnRestrictionShape } from './restedThisTurn';
import { frozenRestrictionShape } from './frozen';
import { effectiveRequiredEnergyMinRestrictionShape } from './effectiveRequiredEnergyMin';
import { effectiveRequiredEnergyMaxRestrictionShape } from './effectiveRequiredEnergyMax';
import { effectiveRequiredEnergyMaxDynamicRestrictionShape } from './effectiveRequiredEnergyMaxDynamic';
import { returnBaseToHandRestrictionShape } from './returnBaseToHand';
import { ignoreEnergyRestrictionShape } from './ignoreEnergy';
import { ignoreApRestrictionShape } from './ignoreAp';
import { isRaidedRestrictionShape } from './isRaided';
import { visibilityRestrictionShape } from './visibility';
import { baseBpMinRestrictionShape } from './baseBpMin';
import { baseBpMaxRestrictionShape } from './baseBpMax';
import { bpBelowBaseRestrictionShape } from './bpBelowBase';
import { statComparisonsRestrictionShape } from './statComparisons';
import { matchesLastMovedCardAnyOfRestrictionShape } from './matchesLastMovedCardAnyOf';
import { chosenByAbilityThisTurnRestrictionShape } from './chosenByAbilityThisTurn';
import { matchesChosenCardPropertiesRestrictionShape } from './matchesChosenCardProperties';
import { excludesChosenCardPropertiesRestrictionShape } from './excludesChosenCardProperties';
import { matchesSourceCardPropertiesRestrictionShape } from './matchesSourceCardProperties';
import { cardsUnderCountRestrictionShape } from './cardsUnderCount';
import { matchesSavedScalarRequiredEnergyRestrictionShape } from './matchesSavedScalarRequiredEnergy';
import { raidEventRestrictionShape } from './raidEvent';
import { fulfillsRequiredEnergyRestrictionShape } from './fulfillsRequiredEnergy';
import { canRaidRestrictionShape } from './canRaid';
import { selectionRequiredEnergyMinRestrictionShape } from './selectionRequiredEnergyMin';

export const CardRestrictionsSchema: z.ZodType<RecursiveCardRestrictions> = z.lazy(() =>
  z
    .object({
      ...colorRestrictionShape,
      ...apMinRestrictionShape,
      ...apMaxRestrictionShape,
      ...energyMaxRestrictionShape,
      ...typeRestrictionShape,
      ...bpMinRestrictionShape,
      ...nameRestrictionShape,
      ...maxSelectionRestrictionShape,
      ...minSelectionRestrictionShape,
      ...allowedSelectionCountsRestrictionShape,
      ...zonesRestrictionShape,
      ...hasTriggerTypeRestrictionShape,
      ...excludeTriggerTypesRestrictionShape,
      ...hasAnyTriggerRestrictionShape,
      ...hasPrintedAbilityTimingRestrictionShape,
      ...hasEffectiveKeywordRestrictionShape,
      ...onlyTurnPlayedRestrictionShape,
      ...excludeSourceRestrictionShape,
      ...isSourceRestrictionShape,
      ...bpMaxRestrictionShape,
      ...excludeRaidRestrictionShape,
      ...hasRaidRestrictionShape,
      ...affinityRestrictionShape,
      ...notAffinityRestrictionShape,
      ...excludeNameRestrictionShape,
      ...energyMinRestrictionShape,
      ...baseRequiredEnergyMinRestrictionShape,
      ...baseRequiredEnergyMaxRestrictionShape,
      ...sourceTypeRestrictionShape,
      ...uniquePropertyRestrictionShape,
      ...matchesRaidSourceRestrictionShape,
      ...savedResultKeyRestrictionShape,
      ...dynamicBpMaxRestrictionShape,
      ...targetFieldRestrictionShape,
      ...createAnyOfRestrictionShape(CardRestrictionsSchema),
      ...hasAttackedThisTurnRestrictionShape,
      ...currentAttackerRestrictionShape,
      ...isRestingRestrictionShape,
      ...cardIdRestrictionShape,
      ...cardNumberRestrictionShape,
      ...energyGenerationMaxRestrictionShape,
      ...hasAnyAffinityRestrictionShape,
      hasActionRestriction: ActionRestrictionSchema.optional(),
      ...sameLineRestrictionShape,
      ...notNamedOnFieldRestrictionShape,
      ...restedThisTurnRestrictionShape,
      ...movedThisTurnRestrictionShape,
      ...frozenRestrictionShape,
      ...effectiveRequiredEnergyMinRestrictionShape,
      ...effectiveRequiredEnergyMaxRestrictionShape,
      ...effectiveRequiredEnergyMaxDynamicRestrictionShape,
      ...returnBaseToHandRestrictionShape,
      ...ignoreEnergyRestrictionShape,
      ...ignoreApRestrictionShape,
      ...isRaidedRestrictionShape,
      ...visibilityRestrictionShape,
      ...baseBpMinRestrictionShape,
      ...baseBpMaxRestrictionShape,
      ...bpBelowBaseRestrictionShape,
      ...statComparisonsRestrictionShape,
      ...matchesLastMovedCardAnyOfRestrictionShape,
      ...chosenByAbilityThisTurnRestrictionShape,
      ...matchesChosenCardPropertiesRestrictionShape,
      ...excludesChosenCardPropertiesRestrictionShape,
      ...matchesSourceCardPropertiesRestrictionShape,
      ...cardsUnderCountRestrictionShape,
      ...matchesSavedScalarRequiredEnergyRestrictionShape,
      ...raidEventRestrictionShape,
      ...fulfillsRequiredEnergyRestrictionShape,
      ...canRaidRestrictionShape,
      ...selectionRequiredEnergyMinRestrictionShape,
      ...selectionStatSumMinRestrictionShape,
      selectionStatSumMax: createSelectionStatSumMaxSchema().optional(),
    })
    .strict()
    .superRefine((value, ctx) => {
      if (value.hasEffectiveKeywordValue !== undefined && value.hasEffectiveKeyword === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['hasEffectiveKeywordValue'],
          message: 'hasEffectiveKeywordValue requires hasEffectiveKeyword',
        });
      }
    }),
);
export type CardRestrictions = z.infer<typeof CardRestrictionsSchema>;

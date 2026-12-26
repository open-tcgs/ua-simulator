import { z } from 'zod';
import { PlayEntryStateFieldEffectSchema } from './playEntryState';
import { BpReferenceModifierFieldEffectSchema } from './bpReferenceModifier';
import {
  type AttackingRestrictionFieldEffect,
  AttackingRestrictionFieldEffectSchema,
} from './attackingRestriction';
import { BlockingRestrictionFieldEffectSchema } from './blockingRestriction';
import { BpRangeModifierFieldEffectSchema } from './bpRangeModifier';
import { ChoiceSelectionModeOverrideFieldEffectSchema } from './choiceSelectionModeOverride';
import { CostReplacementFieldEffectSchema } from './costReplacement';
import { DelayedAbilityFieldEffectSchema } from './delayedAbility';
import { DelayedTriggerFieldEffectSchema } from './delayedTrigger';
import {
  EffectiveCardTypeFieldEffectSchema,
  EffectiveTypeChoiceFieldEffectSchema,
} from './effectiveCardType';
import { EnergyGenerationMultiplierFieldEffectSchema } from './energyGenerationMultiplier';
import { ForceBlockPairFieldEffectSchema } from './forceBlockPair';
import { FirstAttackKeywordFieldEffectSchema } from './firstAttackKeyword';
import { FrontLineEnergyFieldEffectSchema } from './frontLineEnergy';
import {
  BattleOpponentKeywordRemovalFieldEffectSchema,
  RestrictionKeywordRemovalFieldEffectSchema,
  SnapshotKeywordRemovalFieldEffectSchema,
} from './keywordRemoval';
import { ModifyEnergyGenerationFieldEffectSchema } from './modifyEnergyGeneration';
import { ModifyRequiredEnergyFieldEffectSchema } from './modifyRequiredEnergy';
import {
  type MovementRestrictionFieldEffect,
  MovementRestrictionFieldEffectSchema,
} from './movementRestriction';
import { PlayCostReductionFieldEffectSchema } from './playCostReduction';
import {
  PlayPermissionFieldEffectSchema,
  PlayRestrictionFieldEffectSchema,
} from './playPermission';
import { ResolvedAbilityGrantSchema } from './resolvedAbilityGrant';
import { ResolvedCardAttributeSchema } from './resolvedCardAttribute';
import { ResolvedKeywordGrantSchema } from './resolvedKeywordGrant';
import { ReplacementEffectFieldEffectSchema } from './replacementEffect';
import { SnipeTargetRestrictionFieldEffectSchema } from './snipeTargetRestriction';
import {
  AbilityApReadyRestrictionFieldEffectSchema,
  StateChangeRestrictionFieldEffectSchema,
} from './stateChangeRestriction';
import { StatModifierFieldEffectSchema } from './statModifier';
import {
  BattleOpponentAbilitySuppressionFieldEffectSchema,
  CardAbilitySuppressionFieldEffectSchema,
  RestrictionAbilitySuppressionFieldEffectSchema,
  SnapshotAbilitySuppressionFieldEffectSchema,
} from './abilitySuppression';
import { TargetingProtectionFieldEffectSchema } from './targetingProtection';
export * from './abilitySuppression';
export * from './attackingRestriction';
export * from './blockingRestriction';
export * from './bpRangeModifier';
export * from './choiceSelectionModeOverride';
export * from './delayedAbility';
export * from './delayedTrigger';
export * from './effectiveCardType';
export * from './energyGenerationMultiplier';
export * from './forceBlockPair';
export * from './frontLineEnergy';
export * from './keywordRemoval';
export * from './modifyEnergyGeneration';
export * from './modifyRequiredEnergy';
export * from './movementRestriction';
export * from './playCostReduction';
export * from './replacementEffect';
export * from './snipeTargetRestriction';
export * from './stateChangeRestriction';
export * from './statModifier';
export * from './targetingProtection';

export const FieldEffectSchema = z.union([
  FirstAttackKeywordFieldEffectSchema,
  BpReferenceModifierFieldEffectSchema,
  ReplacementEffectFieldEffectSchema,
  PlayCostReductionFieldEffectSchema,
  PlayPermissionFieldEffectSchema,
  PlayRestrictionFieldEffectSchema,
  TargetingProtectionFieldEffectSchema,
  ModifyEnergyGenerationFieldEffectSchema,
  ModifyRequiredEnergyFieldEffectSchema,
  ResolvedAbilityGrantSchema,
  ResolvedCardAttributeSchema,
  ResolvedKeywordGrantSchema,
  FrontLineEnergyFieldEffectSchema,
  ChoiceSelectionModeOverrideFieldEffectSchema,
  CostReplacementFieldEffectSchema,
  BpRangeModifierFieldEffectSchema,
  StatModifierFieldEffectSchema,
  BattleOpponentKeywordRemovalFieldEffectSchema,
  RestrictionKeywordRemovalFieldEffectSchema,
  SnapshotKeywordRemovalFieldEffectSchema,
  BattleOpponentAbilitySuppressionFieldEffectSchema,
  CardAbilitySuppressionFieldEffectSchema,
  RestrictionAbilitySuppressionFieldEffectSchema,
  SnapshotAbilitySuppressionFieldEffectSchema,
  MovementRestrictionFieldEffectSchema,
  AbilityApReadyRestrictionFieldEffectSchema,
  StateChangeRestrictionFieldEffectSchema,
  DelayedAbilityFieldEffectSchema,
  BlockingRestrictionFieldEffectSchema,
  AttackingRestrictionFieldEffectSchema,
  ForceBlockPairFieldEffectSchema,
  SnipeTargetRestrictionFieldEffectSchema,
  DelayedTriggerFieldEffectSchema,
  EffectiveCardTypeFieldEffectSchema,
  EffectiveTypeChoiceFieldEffectSchema,
  EnergyGenerationMultiplierFieldEffectSchema,
  PlayEntryStateFieldEffectSchema,
]);
export type FieldEffect = z.infer<typeof FieldEffectSchema>;

export function isMovementRestrictionFieldEffect(
  effect: FieldEffect,
): effect is MovementRestrictionFieldEffect {
  return effect.type === 'movementRestriction';
}

export function isAttackingRestrictionFieldEffect(
  effect: FieldEffect,
): effect is AttackingRestrictionFieldEffect {
  return effect.type === 'attackingRestriction';
}

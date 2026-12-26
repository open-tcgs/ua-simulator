import { drawHandler } from './draw';
import { addBpReferenceModifierHandler } from './addBpReferenceModifier';
import { chooseTargetHandler } from './chooseTarget';
import { chooseScalarHandler } from './chooseScalar';
import { declareAffinityHandler } from './declareAffinity';
import { saveBpReferenceHandler } from './saveBpReference';
import { sidelineHandler } from './sideline';
import { modifyBPHandler } from './modifyBP';
import { gainKeywordHandler } from './gainKeyword';
import { removeKeywordHandler } from './removeKeyword';
import { moveToZoneHandler } from './moveToZone';
import { lineMoveHandler } from './lineMove';
import { moveGroupedCardsHandler } from './moveGroupedCards';
import { switchStateHandler } from './switchState';
import { gainEnergyGenerationHandler } from './gainEnergyGeneration';
import { replacementEffectHandler } from './replacementEffect';
import { suppressAbilitiesHandler } from './suppressAbilities';
import { restandApHandler } from './restandAp';
import { triggerAbilityHandler } from './triggerAbility';
import { swapHandler } from './swap';
import { gainAbilityHandler } from './gainAbility';
import { grantCostReplacementHandler } from './grantCostReplacement';
import { reduceRequiredEnergyHandler } from './reduceRequiredEnergy';
import { playCardHandler } from './playCard';
import { lookAtTopDeckHandler } from './lookAtTopDeck';
import { placeRemainingLookedCardsHandler } from './placeRemainingLookedCards';
import { raidHandler } from './raid';
import { transferRaidTopHandler } from './transferRaidTop';
import { reducePlayCostHandler } from './reducePlayCost';
import { reduceExtraDrawCostHandler } from './reduceExtraDrawCost';
import { searchZoneHandler } from './searchZone';
import { placeFromDeckHandler } from './placeFromDeck';
import { deRaidHandler } from './deraid';
import { revealHandler } from './reveal';
import { useLookedCardsResultHandler } from './useLookedCardsResult';
import { grantTargetingProtectionHandler } from './grantTargetingProtection';
import { generateEnergyFromFrontLineHandler } from './generateEnergyFromFrontLine';
import { setPlayEntryStateHandler } from './setPlayEntryState';
import { preventApReadyByAbilitiesHandler } from './preventApReadyByAbilities';
import { preventHandPlayHandler } from './preventHandPlay';
import { modifyChoiceSelectionModeHandler } from './modifyChoiceSelectionMode';
import { modifyNextBpRangeHandler } from './modifyNextBpRange';
import { modifyBpRangeHandler } from './modifyBpRange';
import { placeUnderTargetHandler } from './placeUnder';
import { dealDamageHandler } from './dealDamage';
import { copyBaseAbilitiesHandler } from './copyBaseAbilities';
import { preventMovementHandler } from './preventMovement';
import { preventBlockingHandler } from './preventBlocking';
import { preventAttackDamageHandler } from './preventAttackDamage';
import { preventAttackingHandler } from './preventAttacking';
import { modifySnipeTargetRestrictionsHandler } from './modifySnipeTargetRestrictions';
import { modifyFrontLineLimitHandler } from './modifyFrontLineLimit';
import { delayedTriggerHandler } from './delayedTrigger';
import { scheduleDelayedAbilityHandler } from './scheduleDelayedAbility';
import { forceBlockPairHandler } from './forceBlockPair';
import { createStateChangeRestrictionHandler } from './createStateChangeRestriction';
import { winGameHandler } from './winGame';
import { setEffectiveTypeChoiceHandler } from './setEffectiveTypeChoice';
import { addEffectiveTypeHandler } from './addEffectiveType';
import { modifyEnergyGenerationMultiplierHandler } from './modifyEnergyGenerationMultiplier';
import { ActionHandler, ActionHandlerRegistry } from './types';

export type { ActionHandler };

export const actionHandlers: ActionHandlerRegistry = {
  saveBpReference: saveBpReferenceHandler,
  addBpReferenceModifier: addBpReferenceModifierHandler,
  draw: drawHandler,
  chooseScalar: chooseScalarHandler,
  declareAffinity: declareAffinityHandler,
  chooseTarget: chooseTargetHandler,
  sideline: sidelineHandler,
  playCard: playCardHandler,
  switchState: switchStateHandler,
  modifyBP: modifyBPHandler,
  gainKeyword: gainKeywordHandler,
  removeKeyword: removeKeywordHandler,
  moveToZone: moveToZoneHandler,
  lineMove: lineMoveHandler,
  moveGroupedCards: moveGroupedCardsHandler,
  lookAtTopDeck: lookAtTopDeckHandler,
  placeRemainingLookedCards: placeRemainingLookedCardsHandler,
  gainEnergyGeneration: gainEnergyGenerationHandler,
  replacementEffect: replacementEffectHandler,
  suppressAbilities: suppressAbilitiesHandler,
  restandAp: restandApHandler,
  triggerAbility: triggerAbilityHandler,
  swap: swapHandler,
  gainAbility: gainAbilityHandler,
  grantCostReplacement: grantCostReplacementHandler,
  reduceRequiredEnergy: reduceRequiredEnergyHandler,
  raid: raidHandler,
  transferRaidTop: transferRaidTopHandler,
  reducePlayCost: reducePlayCostHandler,
  reduceExtraDrawCost: reduceExtraDrawCostHandler,
  searchZone: searchZoneHandler,
  placeFromDeck: placeFromDeckHandler,
  deRaid: deRaidHandler,
  reveal: revealHandler,
  useLookedCardsResult: useLookedCardsResultHandler,
  grantTargetingProtection: grantTargetingProtectionHandler,
  generateEnergyFromFrontLine: generateEnergyFromFrontLineHandler,
  preventApReadyByAbilities: preventApReadyByAbilitiesHandler,
  preventHandPlay: preventHandPlayHandler,
  setPlayEntryState: setPlayEntryStateHandler,
  modifyChoiceSelectionMode: modifyChoiceSelectionModeHandler,
  modifyNextBpRange: modifyNextBpRangeHandler,
  modifyBpRange: modifyBpRangeHandler,
  placeUnder: placeUnderTargetHandler,
  dealDamage: dealDamageHandler,
  copyBaseAbilities: copyBaseAbilitiesHandler,
  preventMovement: preventMovementHandler,
  preventBlocking: preventBlockingHandler,
  preventAttackDamage: preventAttackDamageHandler,
  preventAttacking: preventAttackingHandler,
  modifySnipeTargetRestrictions: modifySnipeTargetRestrictionsHandler,
  modifyFrontLineLimit: modifyFrontLineLimitHandler,
  delayedTrigger: delayedTriggerHandler,
  scheduleDelayedAbility: scheduleDelayedAbilityHandler,
  forceBlockPair: forceBlockPairHandler,
  createStateChangeRestriction: createStateChangeRestrictionHandler,
  winGame: winGameHandler,
  addEffectiveType: addEffectiveTypeHandler,
  setEffectiveTypeChoice: setEffectiveTypeChoiceHandler,
  modifyEnergyGenerationMultiplier: modifyEnergyGenerationMultiplierHandler,
};

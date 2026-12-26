import { z } from 'zod';

export const CANONICAL_ACTION_TYPE_VALUES = [
  'draw',
  'chooseTarget',
  'sideline',
  'playCard',
  'switchState',
  'modifyBP',
  'gainKeyword',
  'removeKeyword',
  'moveToZone',
  'lineMove',
  'gainEnergyGeneration',
  'replacementEffect',
  'suppressAbilities',
  'restandAp',
  'triggerAbility',
  'swap',
  'gainAbility',
  'addEffectiveType',
  'grantCostReplacement',
  'reduceRequiredEnergy',
  'raid',
  'transferRaidTop',
  'reducePlayCost',
  'reduceExtraDrawCost',
  'searchZone',
  'moveGroupedCards',
  'placeFromDeck',
  'deRaid',
  'reveal',
  'grantTargetingProtection',
  'generateEnergyFromFrontLine',
  'preventApReadyByAbilities',
  'preventHandPlay',
  'modifyChoiceSelectionMode',
  'modifyNextBpRange',
  'modifyBpRange',
  'placeUnder',
  'dealDamage',
  'copyBaseAbilities',
  'preventMovement',
  'preventBlocking',
  'preventAttackDamage',
  'preventAttacking',
  'modifySnipeTargetRestrictions',
  'delayedTrigger',
  'scheduleDelayedAbility',
  'modifyFrontLineLimit',
  'forceBlockPair',
  'createStateChangeRestriction',
  'winGame',
  'chooseScalar',
  'declareAffinity',
  'saveBpReference',
  'addBpReferenceModifier',
  'modifyEnergyGenerationMultiplier',
  'setPlayEntryState',
  'setEffectiveTypeChoice',
] as const;

export const TOP_DECK_ACTION_TYPES = [
  'lookAtTopDeck',
  'moveLookedCards',
  'playLookedCards',
  'placeRemainingLookedCards',
  'chooseLookedCardsDestination',
  'useLookedCardsResult',
] as const;

export const ALL_ACTION_TYPES = [
  ...CANONICAL_ACTION_TYPE_VALUES,
  ...TOP_DECK_ACTION_TYPES,
] as const;

export const CanonicalActionTypeSchema = z.enum(CANONICAL_ACTION_TYPE_VALUES);
export const TopDeckActionTypeSchema = z.enum(TOP_DECK_ACTION_TYPES);
export const ActionTypeSchema = z.enum(ALL_ACTION_TYPES);

export type ActionType = z.infer<typeof ActionTypeSchema>;
export type CanonicalActionType = z.infer<typeof CanonicalActionTypeSchema>;
export type TopDeckActionType = z.infer<typeof TopDeckActionTypeSchema>;

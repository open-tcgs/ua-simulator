import { CANONICAL_ACTION_TYPE_VALUES, type CanonicalActionType } from './actionTypes';
import type { BaseEffectAction } from './base';
import type { TopDeckAction } from './deckWindow';
import type { CanonicalEffectAction as SchemaCanonicalEffectAction } from './publicTypes';

export type { BaseEffectAction } from './base';

export type CanonicalEffectAction = SchemaCanonicalEffectAction;
export type EffectActionWithTopDeck = CanonicalEffectAction | TopDeckAction;

export type ChooseTargetAction = Extract<CanonicalEffectAction, { type: 'chooseTarget' }>;
export type ChooseScalarAction = Extract<CanonicalEffectAction, { type: 'chooseScalar' }>;
export type DrawAction = Extract<CanonicalEffectAction, { type: 'draw' }>;
export type SidelineAction = Extract<CanonicalEffectAction, { type: 'sideline' }>;
export type PlayCardAction = Extract<CanonicalEffectAction, { type: 'playCard' }>;
export type SwitchStateAction = Extract<CanonicalEffectAction, { type: 'switchState' }>;
export type ModifyBPAction = Extract<CanonicalEffectAction, { type: 'modifyBP' }>;
export type ModifyFrontLineLimitAction = Extract<
  CanonicalEffectAction,
  { type: 'modifyFrontLineLimit' }
>;
export type ForceBlockPairAction = Extract<CanonicalEffectAction, { type: 'forceBlockPair' }>;
export type ModifyNextBpRangeAction = Extract<CanonicalEffectAction, { type: 'modifyNextBpRange' }>;
export type GainKeywordAction = Extract<CanonicalEffectAction, { type: 'gainKeyword' }>;
export type RemoveKeywordAction = Extract<CanonicalEffectAction, { type: 'removeKeyword' }>;
export type MoveToZoneAction = Extract<CanonicalEffectAction, { type: 'moveToZone' }>;
export type LineMoveAction = Extract<CanonicalEffectAction, { type: 'lineMove' }>;
export type LineMoveOutcome = NonNullable<LineMoveAction['lineMoveOutcomes']>[number];
export type MoveGroupedCardsAction = Extract<CanonicalEffectAction, { type: 'moveGroupedCards' }>;
export type GainEnergyGenerationAction = Extract<
  CanonicalEffectAction,
  { type: 'gainEnergyGeneration' }
>;
export type ReplacementEffectAction = Extract<CanonicalEffectAction, { type: 'replacementEffect' }>;
export type SuppressAbilitiesAction = Extract<CanonicalEffectAction, { type: 'suppressAbilities' }>;
export type RestandApAction = Extract<CanonicalEffectAction, { type: 'restandAp' }>;
export type TriggerAbilityAction = Extract<CanonicalEffectAction, { type: 'triggerAbility' }>;
export type SwapAction = Extract<CanonicalEffectAction, { type: 'swap' }>;
export type GainAbilityAction = Extract<CanonicalEffectAction, { type: 'gainAbility' }>;
export type AddEffectiveTypeAction = Extract<CanonicalEffectAction, { type: 'addEffectiveType' }>;
export type GrantCostReplacementAction = Extract<
  CanonicalEffectAction,
  { type: 'grantCostReplacement' }
>;
export type ReduceRequiredEnergyAction = Extract<
  CanonicalEffectAction,
  { type: 'reduceRequiredEnergy' }
>;
export type RaidAction = Extract<CanonicalEffectAction, { type: 'raid' }>;
export type ReducePlayCostAction = Extract<CanonicalEffectAction, { type: 'reducePlayCost' }>;
export type ReduceExtraDrawCostAction = Extract<
  CanonicalEffectAction,
  { type: 'reduceExtraDrawCost' }
>;
export type SearchZoneAction = Extract<CanonicalEffectAction, { type: 'searchZone' }>;
export type PlaceFromDeckAction = Extract<CanonicalEffectAction, { type: 'placeFromDeck' }>;
export type DeRaidAction = Extract<CanonicalEffectAction, { type: 'deRaid' }>;
export type RevealAction = Extract<CanonicalEffectAction, { type: 'reveal' }>;
export type GrantTargetingProtectionAction = Extract<
  CanonicalEffectAction,
  { type: 'grantTargetingProtection' }
>;
export type GenerateEnergyFromFrontLineAction = Extract<
  CanonicalEffectAction,
  { type: 'generateEnergyFromFrontLine' }
>;
export type PreventHandPlayAction = Extract<CanonicalEffectAction, { type: 'preventHandPlay' }>;
export type ModifyChoiceSelectionModeAction = Extract<
  CanonicalEffectAction,
  { type: 'modifyChoiceSelectionMode' }
>;
export type PlaceUnderAction = Extract<CanonicalEffectAction, { type: 'placeUnder' }>;
export type DealDamageAction = Extract<CanonicalEffectAction, { type: 'dealDamage' }>;
export type CopyBaseAbilitiesAction = Extract<CanonicalEffectAction, { type: 'copyBaseAbilities' }>;
export type PreventMovementAction = Extract<CanonicalEffectAction, { type: 'preventMovement' }>;
export type PreventBlockingAction = Extract<CanonicalEffectAction, { type: 'preventBlocking' }>;
export type PreventAttackingAction = Extract<CanonicalEffectAction, { type: 'preventAttacking' }>;
export type ModifySnipeTargetRestrictionsAction = Extract<
  CanonicalEffectAction,
  { type: 'modifySnipeTargetRestrictions' }
>;
export type DelayedTriggerAction = Extract<CanonicalEffectAction, { type: 'delayedTrigger' }>;
export type ScheduleDelayedAbilityAction = Extract<
  CanonicalEffectAction,
  { type: 'scheduleDelayedAbility' }
>;
export type CreateStateChangeRestrictionAction = Extract<
  CanonicalEffectAction,
  { type: 'createStateChangeRestriction' }
>;
export type WinGameAction = Extract<CanonicalEffectAction, { type: 'winGame' }>;
export type ModifyEnergyGenerationMultiplierAction = Extract<
  CanonicalEffectAction,
  { type: 'modifyEnergyGenerationMultiplier' }
>;

export const CANONICAL_ACTION_TYPES =
  CANONICAL_ACTION_TYPE_VALUES satisfies readonly CanonicalActionType[];

export const TARGETING_ACTION_TYPES = [
  'chooseTarget',
  'sideline',
  'switchState',
  'modifyBP',
  'gainKeyword',
  'removeKeyword',
  'gainEnergyGeneration',
  'suppressAbilities',
  'gainAbility',
  'grantCostReplacement',
  'reduceRequiredEnergy',
  'grantTargetingProtection',
] as const satisfies readonly CanonicalActionType[];

export const MOVEMENT_ACTION_TYPES = [
  'moveToZone',
  'lineMove',
  'moveGroupedCards',
  'searchZone',
  'swap',
  'deRaid',
  'placeUnder',
  'transferRaidTop',
] as const satisfies readonly CanonicalActionType[];

export const DECK_ACTION_TYPES = [
  'placeFromDeck',
  'reveal',
] as const satisfies readonly CanonicalActionType[];

export const PLAY_ACTION_TYPES = ['playCard'] as const satisfies readonly CanonicalActionType[];

export const DRAW_ACTION_TYPES = ['draw'] as const satisfies readonly CanonicalActionType[];

export const META_ACTION_TYPES = [
  'addBpReferenceModifier',
  'replacementEffect',
  'addEffectiveType',
  'setEffectiveTypeChoice',
  'reducePlayCost',
  'reduceExtraDrawCost',
  'restandAp',
  'triggerAbility',
  'raid',
  'generateEnergyFromFrontLine',
  'preventApReadyByAbilities',
  'preventHandPlay',
  'modifyChoiceSelectionMode',
  'modifyNextBpRange',
  'modifyBpRange',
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
  'modifyEnergyGenerationMultiplier',
  'setPlayEntryState',
] as const satisfies readonly CanonicalActionType[];

const familyTypeValues = [
  ...TARGETING_ACTION_TYPES,
  ...MOVEMENT_ACTION_TYPES,
  ...DECK_ACTION_TYPES,
  ...PLAY_ACTION_TYPES,
  ...DRAW_ACTION_TYPES,
  ...META_ACTION_TYPES,
];
const uniqueFamilyTypeValues = new Set(familyTypeValues);

if (uniqueFamilyTypeValues.size !== familyTypeValues.length) {
  throw new Error('Effect action type families contain duplicate entries.');
}
if (uniqueFamilyTypeValues.size !== CANONICAL_ACTION_TYPES.length) {
  throw new Error(
    'Effect action type families must cover every canonical action type exactly once.',
  );
}

export type TargetingEffectAction = Extract<
  CanonicalEffectAction,
  { type: (typeof TARGETING_ACTION_TYPES)[number] }
>;
export type MovementEffectAction = Extract<
  CanonicalEffectAction,
  { type: (typeof MOVEMENT_ACTION_TYPES)[number] }
>;
export type DeckEffectAction = Extract<
  CanonicalEffectAction,
  { type: (typeof DECK_ACTION_TYPES)[number] }
>;
export type PlayEffectAction = Extract<
  CanonicalEffectAction,
  { type: (typeof PLAY_ACTION_TYPES)[number] }
>;
export type DrawEffectAction = Extract<
  CanonicalEffectAction,
  { type: (typeof DRAW_ACTION_TYPES)[number] }
>;
export type MetaEffectAction = Extract<
  CanonicalEffectAction,
  { type: (typeof META_ACTION_TYPES)[number] }
>;

const _baseActionTypeCheck: BaseEffectAction['type'] = CANONICAL_ACTION_TYPES[0];
void _baseActionTypeCheck;

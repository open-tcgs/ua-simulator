import { EffectResolver, ResolutionResult, isResolutionResult } from './effectResolver/engine';
import {
  getFrontLineLimit as getFrontLineLimitFn,
  getFrontLineLimitAfterPlacement as getFrontLineLimitAfterPlacementFn,
} from './effectResolver/queries/getFrontLineLimit';
import { getEffectivePlayCost as getEffectivePlayCostFn } from './effectResolver/queries/getEffectivePlayCost';
import { conditionsMet as conditionsMetFn } from './effectResolver/queries/conditions';
import { canAffordCost as canAffordCostFn } from './effectResolver/queries/canAffordCost';
import { getRequiredBlockerIdsForCurrentAttack as getRequiredBlockerIdsForCurrentAttackFn } from './effectResolver/queries/canSkipBlock';
import { commitTriggers as commitTriggersFn } from './effectResolver/logic/commitTriggers';
import { resolvePendingAbilityQueue as resolvePendingAbilityQueueFn } from './effectResolver/logic/pendingAbility/resolvePendingAbilityQueue';
import { confirmAbilityTargets as confirmAbilityTargetsFn } from './effectResolver/logic/confirmAbilityTargets/confirmAbilityTargets';

export type { ResolutionResult };
export { EffectResolver, isResolutionResult };

// Re-export EffectResolver singleton for primary access
Object.assign(EffectResolver.query, {
  canAffordCost: canAffordCostFn,
  conditionsMet: conditionsMetFn,
  getEffectivePlayCost: getEffectivePlayCostFn,
  getFrontLineLimit: getFrontLineLimitFn,
  getFrontLineLimitAfterPlacement: getFrontLineLimitAfterPlacementFn,
  getRequiredBlockerIdsForCurrentAttack: getRequiredBlockerIdsForCurrentAttackFn,
});
Object.assign(EffectResolver, {
  commitTriggers: commitTriggersFn,
  confirmAbilityTargets: confirmAbilityTargetsFn,
  resolvePendingAbilityQueue: resolvePendingAbilityQueueFn,
});
export const query = EffectResolver.query;

// Re-export Queries (Delegated to singleton)
export const getPlayerField: typeof EffectResolver.query.getPlayerField = (...args) =>
  EffectResolver.query.getPlayerField(...args);
export const getOpponentField: typeof EffectResolver.query.getOpponentField = (...args) =>
  EffectResolver.query.getOpponentField(...args);
export const findCardById: typeof EffectResolver.query.findCardById = (...args) =>
  EffectResolver.query.findCardById(...args);
export const resolveTargetIds: typeof EffectResolver.query.resolveTargetIds = (...args) =>
  EffectResolver.query.resolveTargetIds(...args);
export const matchesRestrictions: typeof EffectResolver.query.matchesRestrictions = (...args) =>
  EffectResolver.query.matchesRestrictions(...args);
export const findCardContainer: typeof EffectResolver.query.findCardContainer = (...args) =>
  EffectResolver.query.findCardContainer(...args);
export const getValidTargetsForAction: typeof EffectResolver.query.getValidTargetsForAction = (
  ...args
) => EffectResolver.query.getValidTargetsForAction(...args);
export const getDamageValue: typeof EffectResolver.query.getDamageValue = (...args) =>
  EffectResolver.query.getDamageValue(...args);
export const getImpactValue: typeof EffectResolver.query.getImpactValue = (...args) =>
  EffectResolver.query.getImpactValue(...args);
export const hasNullifyImpact: typeof EffectResolver.query.hasNullifyImpact = (...args) =>
  EffectResolver.query.hasNullifyImpact(...args);
export const hasSnipe: typeof EffectResolver.query.hasSnipe = (...args) =>
  EffectResolver.query.hasSnipe(...args);
export const hasDoubleAttack: typeof EffectResolver.query.hasDoubleAttack = (...args) =>
  EffectResolver.query.hasDoubleAttack(...args);
export const hasDoubleBlock: typeof EffectResolver.query.hasDoubleBlock = (...args) =>
  EffectResolver.query.hasDoubleBlock(...args);
export const getPower: typeof EffectResolver.query.getPower = (...args) =>
  EffectResolver.query.getPower(...args);
export const getFrontLineLimit: typeof EffectResolver.query.getFrontLineLimit = (...args) =>
  (EffectResolver.query.getFrontLineLimit ?? getFrontLineLimitFn)(...args);
export const getFrontLineLimitAfterPlacement: typeof EffectResolver.query.getFrontLineLimitAfterPlacement =
  (...args) =>
    (EffectResolver.query.getFrontLineLimitAfterPlacement ?? getFrontLineLimitAfterPlacementFn)(
      ...args,
    );
export const getUnitFromLine: typeof EffectResolver.query.getUnitFromLine = (...args) =>
  EffectResolver.query.getUnitFromLine(...args);
export const getEffectiveEnergyGeneration: typeof EffectResolver.query.getEffectiveEnergyGeneration =
  (...args) => EffectResolver.query.getEffectiveEnergyGeneration(...args);
export const getEffectiveRequiredEnergy: typeof EffectResolver.query.getEffectiveRequiredEnergy = (
  ...args
) => EffectResolver.query.getEffectiveRequiredEnergy(...args);
export const isLegalBlocker: typeof EffectResolver.query.isLegalBlocker = (...args) =>
  EffectResolver.query.isLegalBlocker(...args);
export const canSkipBlock: typeof EffectResolver.query.canSkipBlock = (...args) =>
  EffectResolver.query.canSkipBlock(...args);
export const getRequiredBlockerIdsForCurrentAttack: typeof EffectResolver.query.getRequiredBlockerIdsForCurrentAttack =
  (...args) =>
    (
      EffectResolver.query.getRequiredBlockerIdsForCurrentAttack ??
      getRequiredBlockerIdsForCurrentAttackFn
    )(...args);
export const canPlayCard: typeof EffectResolver.query.canPlayCard = (...args) =>
  EffectResolver.query.canPlayCard(...args);
export const canEnterFieldZone: typeof EffectResolver.query.canEnterFieldZone = (...args) =>
  EffectResolver.query.canEnterFieldZone(...args);
export const checkPlayRestrictions: typeof EffectResolver.query.checkPlayRestrictions = (...args) =>
  EffectResolver.query.checkPlayRestrictions(...args);
export const conditionsMet: typeof EffectResolver.query.conditionsMet = (...args) =>
  (EffectResolver.query.conditionsMet ?? conditionsMetFn)(...args);
export const canAffordCost: typeof EffectResolver.query.canAffordCost = (...args) =>
  (EffectResolver.query.canAffordCost ?? canAffordCostFn)(...args);
export const getEffectivePlayCost: typeof EffectResolver.query.getEffectivePlayCost = (...args) =>
  (EffectResolver.query.getEffectivePlayCost ?? getEffectivePlayCostFn)(...args);

export const hasRaidTargets: typeof EffectResolver.query.hasRaidTargets = (...args) =>
  EffectResolver.query.hasRaidTargets(...args);
export const getDisplayableCardsUnder: typeof EffectResolver.query.getDisplayableCardsUnder = (
  ...args
) => EffectResolver.query.getDisplayableCardsUnder(...args);
export const canViewerSeeCardUnderFace: typeof EffectResolver.query.canViewerSeeCardUnderFace = (
  ...args
) => EffectResolver.query.canViewerSeeCardUnderFace(...args);
export const getAbilityTargetZones: typeof EffectResolver.query.getAbilityTargetZones = (...args) =>
  EffectResolver.query.getAbilityTargetZones(...args);
export const isTargetProtected: typeof EffectResolver.query.isTargetProtected = (...args) =>
  EffectResolver.query.isTargetProtected(...args);
export const isLegalSnipeTarget: typeof EffectResolver.query.isLegalSnipeTarget = (...args) =>
  EffectResolver.query.isLegalSnipeTarget(...args);
export const getLegalSnipeTargetIds: typeof EffectResolver.query.getLegalSnipeTargetIds = (
  ...args
) => EffectResolver.query.getLegalSnipeTargetIds(...args);
export { hasAbleMustAttackIfAbleAttacker } from './effectResolver/logic/combat/queries';

// Re-export Orchestration Handlers (Delegated to singleton)
export const resolvePendingAbilityQueue: typeof EffectResolver.resolvePendingAbilityQueue = (
  ...args
) => (EffectResolver.resolvePendingAbilityQueue ?? resolvePendingAbilityQueueFn)(...args);
export const triggerAbilities: typeof EffectResolver.triggerAbilities = (...args) =>
  EffectResolver.triggerAbilities(...args);
export const executeActions: typeof EffectResolver.executeActions = (...args) =>
  EffectResolver.executeActions(...args);
export const confirmAbilityTargets: typeof EffectResolver.confirmAbilityTargets = (...args) =>
  (EffectResolver.confirmAbilityTargets ?? confirmAbilityTargetsFn)(...args);
export const commitTriggers: typeof EffectResolver.commitTriggers = (...args) =>
  (EffectResolver.commitTriggers ?? commitTriggersFn)(...args);
export const executeSelectAndPlayCard: typeof EffectResolver.executeSelectAndPlayCard = (...args) =>
  EffectResolver.executeSelectAndPlayCard(...args);
export const resolveCombatTriggers: typeof EffectResolver.resolveCombatTriggers = (...args) =>
  EffectResolver.resolveCombatTriggers(...args);
export const resolveSnipe: typeof EffectResolver.resolveSnipe = (...args) =>
  EffectResolver.resolveSnipe(...args);
export const resolveBattle: typeof EffectResolver.resolveBattle = (...args) =>
  EffectResolver.resolveBattle(...args);
export const resolveSkipBlock: typeof EffectResolver.resolveSkipBlock = (...args) =>
  EffectResolver.resolveSkipBlock(...args);
export const resolveStartAttack: typeof EffectResolver.resolveStartAttack = (...args) =>
  EffectResolver.resolveStartAttack(...args);

export const finishCurrentAndTryNext: typeof EffectResolver.utils.finishCurrentAndTryNext = (
  ...args
) => EffectResolver.utils.finishCurrentAndTryNext(...args);

// Re-export Ability Orchestration (Delegated to singleton)
export const skipPendingAbility: typeof EffectResolver.skipPendingAbility = (...args) =>
  EffectResolver.skipPendingAbility(...args);
export const selectAbilityTarget: typeof EffectResolver.selectAbilityTarget = (...args) =>
  EffectResolver.selectAbilityTarget(...args);
export const clearAbilityTargets: typeof EffectResolver.clearAbilityTargets = (...args) =>
  EffectResolver.clearAbilityTargets(...args);
export const selectAbilityChoice: typeof EffectResolver.selectAbilityChoice = (...args) =>
  EffectResolver.selectAbilityChoice(...args);
export const orchestrateConfirmAbilityTargets: typeof EffectResolver.orchestrateConfirmAbilityTargets =
  (...args) => EffectResolver.orchestrateConfirmAbilityTargets(...args);
export const resolveCardPlacement: typeof EffectResolver.resolveCardPlacement = (...args) =>
  EffectResolver.resolveCardPlacement(...args);
export const cancelPendingPlayCard: typeof EffectResolver.cancelPendingPlayCard = (...args) =>
  EffectResolver.cancelPendingPlayCard(...args);
export const replaceFieldCard: typeof EffectResolver.replaceFieldCard = (...args) =>
  EffectResolver.replaceFieldCard(...args);
export const cancelFieldReplacement: typeof EffectResolver.cancelFieldReplacement = (...args) =>
  EffectResolver.cancelFieldReplacement(...args);
export const acceptMoveReplacement: typeof EffectResolver.acceptMoveReplacement = (...args) =>
  EffectResolver.acceptMoveReplacement(...args);
export const declineMoveReplacement: typeof EffectResolver.declineMoveReplacement = (...args) =>
  EffectResolver.declineMoveReplacement(...args);
export const resolveEffect: typeof EffectResolver.resolveEffect = (...args) =>
  EffectResolver.resolveEffect(...args);

// Re-export Mutators (Delegated to singleton)
export const moveCard: typeof EffectResolver.moveCard = (...args) =>
  EffectResolver.moveCard(...args);
export const payCost: typeof EffectResolver.payCost = (...args) => EffectResolver.payCost(...args);
export const queueAbilityInstance: typeof EffectResolver.queueAbilityInstance = (...args) =>
  EffectResolver.queueAbilityInstance(...args);
export const updateEnergyAvailable: typeof EffectResolver.updateEnergyAvailable = (...args) =>
  EffectResolver.updateEnergyAvailable(...args);
export const playCardLogic: typeof EffectResolver.playCardLogic = (...args) =>
  EffectResolver.playCardLogic(...args);
export const orchestrateRaidTarget: typeof EffectResolver.orchestrateRaidTarget = (...args) =>
  EffectResolver.orchestrateRaidTarget(...args);
export const declineRaidTrigger: typeof EffectResolver.declineRaidTrigger = (...args) =>
  EffectResolver.declineRaidTrigger(...args);

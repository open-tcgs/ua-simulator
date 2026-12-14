import {
  AbilityTiming,
  CardAbility,
  CardInstance,
  GameState,
  INVALID_MOVE,
  ResolutionDecisionToken,
} from '@core-types';
import { TriggerContext, ResolutionResult, Queries } from './types';
import { executeActions } from './execute';
import * as mutators from './mutators';
import * as queries from './queries';
import { canActivateAbility as canActivateAbilityQuery } from './queries/canActivateAbility';
import { updateApAvailable } from '../atoms';
import {
  resolvePendingAbilityQueue,
  confirmAbilityTargets,
  triggerAbilities as logicTriggerAbilities,
  commitTriggers,
  executeSelectAndPlayCard,
  resolveEffect as logicResolveEffect,
} from './logic';

export {
  resolvePendingAbilityQueue,
  confirmAbilityTargets,
  commitTriggers,
  executeSelectAndPlayCard,
} from './logic';

import {
  resolveCombatTriggers,
  resolveSnipe as logicResolveSnipe,
  resolveBattle as logicResolveBattle,
  resolveSkipBlock as logicResolveSkipBlock,
  resolveStartAttack as logicResolveStartAttack,
  resolveCombatState as logicResolveCombatState,
} from './logic/combat';

import {
  skipPendingAbility,
  selectAbilityTarget,
  clearAbilityTargets,
} from './logic/abilityMoves/abilityInputHandlers';
import { selectAbilityChoice } from './logic/abilityMoves/handlers/selectAbilityChoice';
import {
  orchestrateConfirmAbilityTargets,
  resolveCardPlacement,
  cancelPendingPlayCard,
  replaceFieldCard,
  cancelFieldReplacement,
} from './logic/abilityMoves/placementOrchestration';
import { orchestrateRaidTarget } from './logic/abilityMoves/raid/orchestrateRaidTarget';
import { declineRaidTrigger } from './logic/abilityMoves/raid/declineRaidTrigger';
import {
  acceptMoveReplacement,
  declineMoveReplacement,
} from './logic/abilityMoves/moveReplacement';
import { finishCurrentAndTryNext } from './logic/pendingAbility/utils';

export {
  skipPendingAbility,
  selectAbilityTarget,
  clearAbilityTargets,
  selectAbilityChoice,
  orchestrateConfirmAbilityTargets,
  orchestrateRaidTarget,
  declineRaidTrigger,
  resolveCardPlacement,
  cancelPendingPlayCard,
  replaceFieldCard,
  cancelFieldReplacement,
  acceptMoveReplacement,
  declineMoveReplacement,
};

export { executeActions };

export type { TriggerContext, ResolutionResult };
export { isResolutionResult } from './types';

const query: Queries = {
  ...queries,
};

export interface Engine {
  // Queries
  query: Queries;
  // Orchestration (what stages call)
  resolvePendingAbilityQueue: typeof resolvePendingAbilityQueue;
  executeActions: typeof executeActions;
  confirmAbilityTargets: typeof confirmAbilityTargets;
  commitTriggers: typeof commitTriggers;
  executeSelectAndPlayCard: typeof executeSelectAndPlayCard;
  resolveCombatTriggers: typeof resolveCombatTriggers;
  resolveSnipe: typeof resolveSnipe;
  resolveBattle: typeof resolveBattle;
  resolveSkipBlock: typeof resolveSkipBlock;
  resolveStartAttack: typeof resolveStartAttack;
  resolveCombatState: typeof resolveCombatState;
  canActivateAbility: (
    G: GameState,
    ability: CardAbility,
    sourceCardId: string,
    playerId: string,
    context?: TriggerContext,
  ) => boolean;
  triggerAbilities: (
    G: GameState,
    timing: AbilityTiming,
    context?: TriggerContext,
    extraCards?: CardInstance[],
    useBuffer?: boolean,
  ) => boolean | ResolutionResult;

  // Ability Orchestration
  skipPendingAbility: typeof skipPendingAbility;
  // ... (rest should be same)
  selectAbilityTarget: typeof selectAbilityTarget;
  clearAbilityTargets: typeof clearAbilityTargets;
  selectAbilityChoice: typeof selectAbilityChoice;
  orchestrateConfirmAbilityTargets: typeof orchestrateConfirmAbilityTargets;
  orchestrateRaidTarget: (
    G: GameState,
    playerId: string,
    targetId: string,
    turnPlayerId: string,
    expectedDecision?: ResolutionDecisionToken,
  ) => ResolutionResult | 'NEEDS_REPLACEMENT' | typeof INVALID_MOVE;
  declineRaidTrigger: typeof declineRaidTrigger;
  resolveCardPlacement: typeof resolveCardPlacement;
  cancelPendingPlayCard: typeof cancelPendingPlayCard;
  replaceFieldCard: typeof replaceFieldCard;
  cancelFieldReplacement: typeof cancelFieldReplacement;
  acceptMoveReplacement: typeof acceptMoveReplacement;
  declineMoveReplacement: typeof declineMoveReplacement;
  resolveEffect: typeof resolveEffect;

  // Mutators
  moveCard: typeof mutators.moveCard;
  payCost: typeof mutators.payCost;
  queueAbilityInstance: typeof mutators.queueAbilityInstance;
  updateEnergyAvailable: typeof mutators.updateEnergyAvailable;
  updateApAvailable: typeof updateApAvailable;
  playCardLogic: typeof mutators.playCardLogic;
  consumePlayCostReductions: typeof mutators.consumePlayCostReductions;
  utils: {
    finishCurrentAndTryNext: typeof finishCurrentAndTryNext;
  };
}

export const resolveEffect = (
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  playerId: string,
  skipPreamble = false,
  context?: TriggerContext,
) =>
  logicResolveEffect(
    G,
    ability,
    sourceCardId,
    playerId,
    skipPreamble,
    G.activeResolution ? undefined : { executeActions },
    context,
  );

export const triggerAbilities = (
  G: GameState,
  timing: AbilityTiming,
  context: TriggerContext = { playerId: '0' },
  extraCards: CardInstance[] = [],
  useBuffer: boolean = false,
) =>
  logicTriggerAbilities(
    G,
    timing,
    context,
    G.activeResolution ? undefined : { executeActions },
    extraCards,
    useBuffer,
  );

export const resolveBattle = (
  G: GameState,
  blockerIndex: number,
  currentPlayer: string,
  playOrder: string[],
) =>
  logicResolveBattle(
    G,
    blockerIndex,
    currentPlayer,
    playOrder,
    G.activeResolution ? undefined : { executeActions },
  );

export const resolveSkipBlock = (G: GameState, currentPlayer: string, playOrder: string[]) =>
  logicResolveSkipBlock(
    G,
    currentPlayer,
    playOrder,
    G.activeResolution ? undefined : { executeActions },
  );

export const resolveStartAttack = (G: GameState, ctx: TriggerContext) =>
  logicResolveStartAttack(G, ctx.playerId);

export const resolveCombatState = (G: GameState, ctx: TriggerContext) =>
  logicResolveCombatState(G, ctx, G.activeResolution ? undefined : { executeActions });

export const resolveSnipe = (
  G: GameState,
  attackerIndex: number,
  targetIndex: number,
  currentPlayer: string,
  playOrder: string[],
) =>
  logicResolveSnipe(
    G,
    attackerIndex,
    targetIndex,
    currentPlayer,
    playOrder,
    G.activeResolution ? undefined : { executeActions },
  );

export const EffectResolver: Engine = {
  query,
  resolvePendingAbilityQueue: (...args) => resolvePendingAbilityQueue(...args),
  triggerAbilities,
  executeActions,
  confirmAbilityTargets: (...args) => confirmAbilityTargets(...args),
  commitTriggers: (...args) => commitTriggers(...args),
  executeSelectAndPlayCard: (...args) => executeSelectAndPlayCard(...args),
  resolveCombatTriggers,
  resolveSnipe,
  resolveBattle,
  resolveSkipBlock,
  resolveStartAttack,
  resolveCombatState,
  canActivateAbility: (G, ability, sourceCardId, playerId, context?) =>
    canActivateAbilityQuery(G, ability, sourceCardId, playerId, context),
  // Planner entry points can load the ability move modules before this singleton.
  // Read their live bindings when a move runs, after the import cycle has settled.
  skipPendingAbility: (...args) => skipPendingAbility(...args),
  selectAbilityTarget: (...args) => selectAbilityTarget(...args),
  clearAbilityTargets: (...args) => clearAbilityTargets(...args),
  selectAbilityChoice: (...args) => selectAbilityChoice(...args),
  orchestrateConfirmAbilityTargets: (...args) => orchestrateConfirmAbilityTargets(...args),
  orchestrateRaidTarget: (...args) => orchestrateRaidTarget(...args),
  declineRaidTrigger: (...args) => declineRaidTrigger(...args),
  resolveCardPlacement: (...args) => resolveCardPlacement(...args),
  cancelPendingPlayCard: (...args) => cancelPendingPlayCard(...args),
  replaceFieldCard: (...args) => replaceFieldCard(...args),
  cancelFieldReplacement: (...args) => cancelFieldReplacement(...args),
  acceptMoveReplacement: (...args) => acceptMoveReplacement(...args),
  declineMoveReplacement: (...args) => declineMoveReplacement(...args),
  moveCard: mutators.moveCard,
  payCost: mutators.payCost,
  queueAbilityInstance: mutators.queueAbilityInstance,
  updateEnergyAvailable: mutators.updateEnergyAvailable,
  updateApAvailable,
  playCardLogic: mutators.playCardLogic,
  consumePlayCostReductions: mutators.consumePlayCostReductions,
  resolveEffect,
  utils: {
    finishCurrentAndTryNext,
  },
};

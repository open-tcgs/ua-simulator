import { isPrivateHandPick } from '../privateHandView';
import { Ctx, StageConfig } from 'boardgame.io';
import { GameState, ResolutionDecisionToken } from '@core-types';
import { orchestration } from '../moves/ability';
import { executeAndResolve, handleResolutionResult, type StageMoveContext } from './ability.utils';
import { resolvePendingStepSwap } from '../moves/main';
import { matchesPendingPlayDecision } from '../effectResolver/logic/abilityMoves/placementOrchestration';
import {
  StepSwapTargetSchema,
  type StepSwapTarget,
} from '../../types/gameState/resolution/stepSwapTarget';
import { sharedMoves } from './sharedMoves';
import { INVALID_MOVE } from 'boardgame.io/core';
import { getResolverPlayerId } from './resolverOwner';
import { getDecisionOwner } from '../decisionOwnership';
import { chooseLifeRaid } from './lifeRaidChoice';

function getOwnedDecisionPlayerId(
  G: GameState,
  ctx: Ctx,
  stage: string,
): string | typeof INVALID_MOVE {
  const owner = getDecisionOwner(G, ctx, stage);
  return owner.status === 'owned' ? owner.playerID : INVALID_MOVE;
}

export const abilityMoves = {
  skipAbility: (
    { G, events, ctx, flatRaidUndo }: StageMoveContext,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.skipAbility(G, getResolverPlayerId(G, ctx), expectedDecision);
    if (res === INVALID_MOVE) return INVALID_MOVE;
    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },

  cancelPlay: (
    { G, events, ctx, flatRaidUndo }: StageMoveContext,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.cancelPlay(G, getResolverPlayerId(G, ctx), expectedDecision);
    if (res === INVALID_MOVE) return INVALID_MOVE;
    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },

  choosePlacement: (
    { G, events, ctx, flatRaidUndo }: StageMoveContext,
    placement: 'frontLine' | 'energyLine',
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.choosePlacement(
      G,
      getResolverPlayerId(G, ctx),
      placement,
      expectedDecision,
    );
    if (res === INVALID_MOVE) return INVALID_MOVE;
    if (res === 'NEEDS_REPLACEMENT') {
      G.stage = 'pickFieldReplacement';
      events.setStage('pickFieldReplacement');
      return;
    }
    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },

  resolveNextAbility: (
    { G, events, ctx, flatRaidUndo }: StageMoveContext,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.resolveNextAbility(G, getResolverPlayerId(G, ctx), expectedDecision);
    if (res === INVALID_MOVE) return INVALID_MOVE;
    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },

  confirmAbilityTargets: (
    { G, ctx, events, flatRaidUndo }: StageMoveContext,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.confirmAbilityTargets(
      G,
      getResolverPlayerId(G, ctx),
      expectedDecision,
    );
    if (res === INVALID_MOVE) return INVALID_MOVE;

    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },
  confirmLineMoveSelection: (
    { G, ctx, events, flatRaidUndo }: StageMoveContext,
    args: {
      selectedSourceIds: string[];
      outcomes: NonNullable<GameState['activeResolution']>['lineMoveOutcomes'];
    },
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.confirmLineMoveSelection(
      G,
      getResolverPlayerId(G, ctx),
      args,
      expectedDecision,
    );
    if (res === INVALID_MOVE) return INVALID_MOVE;

    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },
  raidTarget: (
    { G, events, ctx, flatRaidUndo }: StageMoveContext,
    targetId: string,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.raidTarget(
      G,
      getResolverPlayerId(G, ctx),
      targetId,
      expectedDecision,
    );
    if (res === INVALID_MOVE) return INVALID_MOVE;
    if (res === 'NEEDS_REPLACEMENT') {
      G.stage = 'pickFieldReplacement';
      events.setStage('pickFieldReplacement');
      return;
    }
    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },
};

export const resolveAbilitiesStage: StageConfig<GameState> = {
  moves: {
    ...sharedMoves,
    ...abilityMoves,
    chooseLifeRaid: { move: chooseLifeRaid, client: false },
  },
};

export const pickTargetMoves = {
  skipAbility: abilityMoves.skipAbility,
  cancelPlay: abilityMoves.cancelPlay,
  declineRaidTrigger: (
    { G, events, ctx, flatRaidUndo }: StageMoveContext,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.declineRaidTrigger(G, getResolverPlayerId(G, ctx), expectedDecision);
    if (res === INVALID_MOVE) return INVALID_MOVE;
    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },

  pickAbilityTarget: (
    { G }: { G: GameState },
    targetId: string,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    return orchestration.pickAbilityTarget(G, targetId, expectedDecision);
  },

  clearAbilityTargets: ({ G }: { G: GameState }, expectedDecision?: ResolutionDecisionToken) =>
    orchestration.clearAbilityTargets(G, expectedDecision),

  confirmAbilityTargets: abilityMoves.confirmAbilityTargets,
  confirmLineMoveSelection: abilityMoves.confirmLineMoveSelection,
  selectTargetAndChoosePlacement: (
    { G, ctx, events, flatRaidUndo }: StageMoveContext,
    targetId: string,
    placement: 'frontLine' | 'energyLine',
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.selectTargetAndChoosePlacement(
      G,
      getResolverPlayerId(G, ctx),
      targetId,
      placement,
      expectedDecision,
    );
    if (res === INVALID_MOVE) return INVALID_MOVE;
    if (res === 'NEEDS_REPLACEMENT') {
      G.stage = 'pickFieldReplacement';
      events.setStage('pickFieldReplacement');
      return;
    }
    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },
  setLineMoveOutcome: (
    { G }: { G: GameState },
    outcome: NonNullable<NonNullable<GameState['activeResolution']>['lineMoveOutcomes']>[number],
    expectedDecision?: ResolutionDecisionToken,
  ) => orchestration.setLineMoveOutcome(G, outcome, expectedDecision),
  raidTarget: abilityMoves.raidTarget,
};

export const pickAbilityTargetStage: StageConfig<GameState> = {
  moves: {
    ...sharedMoves,
    ...pickTargetMoves,
    // Keep selection and its decision revision in sync with the server. A
    // lost or rejected input would make later confirmations stale.
    pickAbilityTarget: {
      move: pickTargetMoves.pickAbilityTarget,
      client: false,
      redact: isPrivateHandPick,
    },
    clearAbilityTargets: { move: pickTargetMoves.clearAbilityTargets, client: false },
    setLineMoveOutcome: { move: pickTargetMoves.setLineMoveOutcome, client: false },
  },
};

export const pickChoiceMoves = {
  pickChoice: (
    { G, ctx, events, flatRaidUndo }: StageMoveContext,
    choiceId: string,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const playerId = getOwnedDecisionPlayerId(G, ctx, 'pickAbilityChoice');
    if (playerId === INVALID_MOVE) return INVALID_MOVE;

    const res = expectedDecision
      ? orchestration.pickChoice(G, playerId, choiceId, expectedDecision)
      : orchestration.pickChoice(G, playerId, choiceId);
    if (res === INVALID_MOVE) return INVALID_MOVE;

    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },

  skipAbility: abilityMoves.skipAbility,
  cancelPlay: abilityMoves.cancelPlay,
};

export const pickAbilityChoiceStage: StageConfig<GameState> = {
  moves: {
    ...sharedMoves,
    ...pickChoiceMoves,
  },
};

export const scalarChoiceMoves = {
  submitScalarChoice: (
    { G, ctx, events, flatRaidUndo }: StageMoveContext,
    value: number,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const playerId = getOwnedDecisionPlayerId(G, ctx, 'chooseScalar');
    if (playerId === INVALID_MOVE) return INVALID_MOVE;
    const res = orchestration.submitScalarChoice(G, playerId, value, expectedDecision);
    if (res === INVALID_MOVE) return INVALID_MOVE;

    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },

  skipAbility: abilityMoves.skipAbility,
  cancelPlay: abilityMoves.cancelPlay,
};

export const chooseScalarStage: StageConfig<GameState> = {
  moves: {
    ...sharedMoves,
    ...scalarChoiceMoves,
  },
};

export const apTargetMoves = {
  submitApSelection: (
    { G, ctx, events, flatRaidUndo }: StageMoveContext,
    indices: number[],
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.submitApSelection(
      G,
      getResolverPlayerId(G, ctx),
      indices,
      expectedDecision,
    );
    if (res === INVALID_MOVE) return INVALID_MOVE;

    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },

  confirmApRestand: (
    { G, ctx, events, flatRaidUndo }: StageMoveContext,
    accept: boolean,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.confirmApRestand(
      G,
      getResolverPlayerId(G, ctx),
      accept,
      expectedDecision,
    );
    if (res === INVALID_MOVE) return INVALID_MOVE;

    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },

  skipAbility: abilityMoves.skipAbility,
  cancelPlay: abilityMoves.cancelPlay,
};

export const pickApTargetStage: StageConfig<GameState> = {
  moves: {
    ...sharedMoves,
    ...apTargetMoves,
  },
};

export const drawChoiceMoves = {
  submitDrawChoice: (
    { G, ctx, events, flatRaidUndo }: StageMoveContext,
    count: number,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const playerId = getOwnedDecisionPlayerId(G, ctx, 'drawChoice');
    if (playerId === INVALID_MOVE) return INVALID_MOVE;

    const res = orchestration.submitDrawChoice(G, playerId, count, expectedDecision);
    if (res === INVALID_MOVE) return INVALID_MOVE;

    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },

  skipAbility: abilityMoves.skipAbility,
  cancelPlay: abilityMoves.cancelPlay,
};

export const drawChoiceStage: StageConfig<GameState> = {
  moves: {
    ...sharedMoves,
    ...drawChoiceMoves,
  },
};

export const replacementMoves = {
  replaceCard: (
    { G, events, ctx, flatRaidUndo }: StageMoveContext,
    target: string | StepSwapTarget,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    if (typeof target !== 'string') {
      const swap = StepSwapTargetSchema.safeParse(target);
      if (!swap.success || !expectedDecision || !matchesPendingPlayDecision(G, expectedDecision))
        return INVALID_MOVE;
      const owner = getOwnedDecisionPlayerId(G, ctx, 'pickFieldReplacement');
      if (owner === INVALID_MOVE) return INVALID_MOVE;
      return executeAndResolve(
        { G, ctx, events, flatRaidUndo },
        () => resolvePendingStepSwap(G, owner, swap.data.cardId),
        'main',
      );
    }
    const res = orchestration.replaceCard(G, target, expectedDecision);
    if (res === INVALID_MOVE) return INVALID_MOVE;

    G.stage = 'resolveAbilities';
    events.setStage('resolveAbilities');

    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },
  cancelReplacement: (
    { G, events, ctx, flatRaidUndo }: StageMoveContext,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.cancelReplacement(G, expectedDecision);
    if (res === INVALID_MOVE) return INVALID_MOVE;
    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },
};

export const pickFieldReplacementStage: StageConfig<GameState> = {
  moves: {
    ...sharedMoves,
    ...replacementMoves,
  },
};

export const moveReplacementMoves = {
  acceptMoveReplacement: {
    redact: true,
    move: (
      { G, events, ctx, flatRaidUndo, playerID }: StageMoveContext & { playerID: string },
      cardId: string,
      expectedDecision?: ResolutionDecisionToken,
    ) => {
      const res = orchestration.acceptMoveReplacement(G, playerID, cardId, expectedDecision);
      if (res === INVALID_MOVE) return INVALID_MOVE;
      if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
    },
  },

  declineMoveReplacement: (
    { G, events, ctx, flatRaidUndo, playerID }: StageMoveContext & { playerID: string },
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const res = orchestration.declineMoveReplacement(G, playerID, expectedDecision);
    if (res === INVALID_MOVE) return INVALID_MOVE;
    if (res) handleResolutionResult({ G, events, ctx, flatRaidUndo, result: res });
  },
};

export const pickMoveReplacementStage: StageConfig<GameState> = {
  moves: {
    ...sharedMoves,
    ...moveReplacementMoves,
  },
};

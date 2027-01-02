import {
  DrawAction,
  GameState,
  LineMoveOutcome,
  matchesActiveResolutionDecisionToken,
  ResolutionDecisionToken,
} from '@core-types';
import { logger } from '@engine/utils';
import { INVALID_MOVE } from 'boardgame.io/core';
import { scalarChoiceOwner } from '../decisionOwnership';
import { executeAbilityDraw } from '../actions/draw';
import { reviseResolutionDecision } from '../effectResolver/logic/resolutionDecision';
import { resolveBpReferenceDecision } from '../effectResolver/logic/bpReference';
import { resolveHandToSidelineEnergyDecision } from '../effectResolver/queries/handToSidelineEnergy';
import {
  resolvePendingAbilityQueue,
  executeSelectAndPlayCard,
  skipPendingAbility,
  selectAbilityTarget,
  clearAbilityTargets,
  selectAbilityChoice,
  EffectResolver,
  orchestrateConfirmAbilityTargets,
  orchestrateRaidTarget,
  declineRaidTrigger,
  resolveCardPlacement,
  cancelPendingPlayCard,
  replaceFieldCard,
  cancelFieldReplacement,
  acceptMoveReplacement,
  declineMoveReplacement,
  ResolutionResult,
} from '../effectResolver';
import { isPendingPlayPlacementRequired } from '../effectResolver/queries/isPendingPlayPlacementRequired';
import {
  isActiveRaidTargetSelection,
  isAwaitingLifeRaidUse,
} from '../effectResolver/logic/abilityMoves/raid/raidDecision';

import { confirmApRestand } from './abilities';

type ConfirmLineMoveSelectionArgs = {
  selectedSourceIds: string[];
  outcomes: NonNullable<GameState['activeResolution']>['lineMoveOutcomes'];
};

function getContinueResolverPlayerId(
  G: GameState,
  resultPlayerId: string | undefined,
  fallbackPlayerId: string,
): string {
  return (
    G.activeResolution?.playerId ||
    G.pendingAbilities[0]?.playerId ||
    resultPlayerId ||
    fallbackPlayerId
  );
}

function toWaitingResult(
  result: { stage?: ResolutionResult['stage']; playerId?: string },
  fallbackPlayerId: string,
): ResolutionResult | typeof INVALID_MOVE {
  if (!result.stage) {
    logger.error('confirmAbilityTargets: status WAITING_FOR_INPUT but resolver stage is undefined');
    return INVALID_MOVE;
  }
  return {
    status: 'WAITING_FOR_INPUT',
    playerId: result.playerId || fallbackPlayerId,
    stage: result.stage,
  };
}

function lineMoveSelectionMatches(selectedSourceIds: string[], currentTargets: string[]): boolean {
  return (
    selectedSourceIds.length === currentTargets.length &&
    selectedSourceIds.every((id, index) => id === currentTargets[index])
  );
}

function submittedLineMoveOutcomesMatch(
  currentOutcomes: LineMoveOutcome[] | undefined,
  submittedOutcomes: LineMoveOutcome[] | undefined,
): boolean {
  return (
    !currentOutcomes?.length ||
    JSON.stringify(currentOutcomes) === JSON.stringify(submittedOutcomes ?? [])
  );
}

function applyLineMoveSelection(G: GameState, args: ConfirmLineMoveSelectionArgs): boolean {
  const active = G.activeResolution;
  if (!active) return false;
  const selectedSourceIds = args.selectedSourceIds ?? [];
  const currentTargets = active.targets ?? [];
  const matchesCurrentSelection = lineMoveSelectionMatches(selectedSourceIds, currentTargets);
  const canUseSubmittedSelection = currentTargets.length === 0;
  if (!matchesCurrentSelection && !canUseSubmittedSelection) return false;
  if (!submittedLineMoveOutcomesMatch(active.lineMoveOutcomes, args.outcomes)) return false;
  if (canUseSubmittedSelection) active.targets = selectedSourceIds;
  active.lineMoveOutcomes = args.outcomes ?? [];
  return true;
}

function isValidPendingLineMoveOutcome(
  active: NonNullable<GameState['activeResolution']>,
  outcome: LineMoveOutcome,
): boolean {
  const action = active.ability?.actions[active.actionIndex ?? 0];
  if (action?.type !== 'lineMove' || !active.targets?.includes(outcome.sourceId)) return false;
  if (outcome.kind !== 'swap') return true;
  return (
    !!outcome.partnerId &&
    outcome.partnerId !== outcome.sourceId &&
    !active.targets.includes(outcome.partnerId)
  );
}

function setPendingLineMoveOutcome(
  G: GameState,
  outcome: LineMoveOutcome,
  expectedDecision?: ResolutionDecisionToken,
): void | typeof INVALID_MOVE {
  if (!matchesRequiredActiveResolutionDecision(G, expectedDecision)) return INVALID_MOVE;
  const active = G.activeResolution!;
  if (!isValidPendingLineMoveOutcome(active, outcome)) return INVALID_MOVE;

  active.lineMoveOutcomes = [
    ...(active.lineMoveOutcomes ?? []).filter(
      (candidate) => candidate.sourceId !== outcome.sourceId,
    ),
    outcome,
  ];
  active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision!);
}

function matchesActiveResolutionDecision(
  G: GameState,
  expectedDecision: ResolutionDecisionToken | undefined,
): boolean {
  return matchesActiveResolutionDecisionToken(G.activeResolution, G.stage ?? '', expectedDecision);
}

function matchesPendingPlacementDecision(
  G: GameState,
  expectedDecision: ResolutionDecisionToken | undefined,
): boolean {
  const current = G.pendingPlayCard?.resolutionDecision;
  if (!current) return false;
  if (!expectedDecision) return false;
  return (
    current.decisionId === expectedDecision.decisionId &&
    current.revision === expectedDecision.revision
  );
}

function matchesRequiredActiveResolutionDecision(
  G: GameState,
  expectedDecision: ResolutionDecisionToken | undefined,
): boolean {
  // Non-interactive calls may not have an active resolution yet. Once an
  // interactive resolution exists, it must carry and receive its durable
  // decision token; treating a missing token as legacy state would allow
  // stale callbacks to mutate that resolution.
  if (!G.activeResolution) return true;
  return (
    !!G.activeResolution.resolutionDecision && matchesActiveResolutionDecision(G, expectedDecision)
  );
}

function isActiveRaidTargetAllowed(G: GameState, targetId: string): boolean {
  if (isAwaitingLifeRaidUse(G)) return false;
  if (G.pendingPlayCard?.isRaid) return G.stage === 'pickRaidTarget';
  return (
    isActiveRaidTargetSelection(G) && G.activeResolution?.validTargets?.includes(targetId) === true
  );
}

function continueAfterHandToSidelineEnergyDecision(
  G: GameState,
  playerID: string,
): ResolutionResult | typeof INVALID_MOVE {
  const decision = G.activeResolution?.resolutionDecision;
  if (!decision) return INVALID_MOVE;

  // Profile acceptance/decline only records the per-card choice. Re-enter the
  // normal confirmation path so costs are actually paid and move-to-sideline
  // actions are validated and executed before the queue advances.
  const confirmation = orchestration.confirmAbilityTargets(G, playerID, decision);
  if (confirmation === INVALID_MOVE) {
    // Declining can make the current selection invalid (for example, a
    // printed-zero card under a Blue-3 restriction). Keep the cards in place
    // and return to target selection instead of treating the public move as
    // illegal or advancing the action.
    resetHandToSidelineProfileSelection(G);
    return { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget', playerId: playerID };
  }
  if (confirmation.status === 'WAITING_FOR_INPUT') return confirmation;
  return confirmation;
}

function resetHandToSidelineProfileSelection(G: GameState): void {
  const active = G.activeResolution;
  if (!active) return;
  const selectedIds = active.targets ?? [];
  const profiles = active.handToSidelineEnergyProfiles;
  if (profiles) {
    const remaining = Object.fromEntries(
      Object.entries(profiles).filter(([cardId]) => !selectedIds.includes(cardId)),
    );
    active.handToSidelineEnergyProfiles = Object.keys(remaining).length > 0 ? remaining : undefined;
  }
  active.targets = [];
}

function resolveAcceptedHandToSidelineDecision(G: GameState, playerID: string): boolean {
  return (
    !G.activeResolution?.pendingHandToSidelineEnergyDecision ||
    resolveHandToSidelineEnergyDecision(G, playerID, true)
  );
}

function isScalarChoiceValid(
  choice: NonNullable<NonNullable<GameState['activeResolution']>['scalarChoice']>,
  value: number,
): boolean {
  if (choice.options?.length) return choice.options.includes(value);
  if (choice.min !== undefined && value < choice.min) return false;
  if (choice.max !== undefined && value > choice.max) return false;
  return Number.isFinite(value);
}

function resumeEnergyComparison(
  G: GameState,
  active: NonNullable<GameState['activeResolution']>,
  lookId: string,
  playerID: string,
  value: number,
) {
  const result = active.deckWindows?.[lookId]?.revealResult;
  if (!active.playerId || !result || result.topCardReference?.ownerId !== playerID)
    return INVALID_MOVE;
  result.comparisonEnergy = value;
  active.scalarChoice = undefined;
  // Retry the same conditional action, preserving the original resolver and count.
  return resolvePendingAbilityQueue(G, active.playerId, active.lastActionResultCount);
}

function saveScalarChoice(
  active: NonNullable<GameState['activeResolution']>,
  choice: NonNullable<NonNullable<GameState['activeResolution']>['scalarChoice']>,
  value: number,
): number | undefined {
  if (choice.affinityOptions) {
    const affinity = choice.affinityOptions[value - 1];
    if (!affinity) return undefined;
    active.savedAffinityResults = {
      ...active.savedAffinityResults,
      [choice.resultKey]: affinity.key,
    };
    return 0;
  }

  active.savedScalarResults = { ...active.savedScalarResults, [choice.resultKey]: value };
  // The queue falls back to this state when the resumed count is zero.
  active.lastActionResultCount = value;
  return value;
}

function getCurrentApSelectionBounds(G: GameState): { min: number; max: number } {
  const active = G.activeResolution;
  const action = active?.ability?.actions?.[active.actionIndex ?? 0];
  if (action?.type !== 'restandAp') return { min: 0, max: 0 };
  const count = typeof action.count === 'number' ? action.count : 1;
  const selectionMax = typeof action.selectionMax === 'number' ? action.selectionMax : count;
  return {
    min: action.selectionMin ?? 0,
    max: selectionMax,
  };
}

function areApIndicesValid(G: GameState, indices: number[]): boolean {
  const active = G.activeResolution;
  const validIndices = new Set(active?.validApIndices ?? []);
  const uniqueIndices = new Set(indices);
  const { min, max } = getCurrentApSelectionBounds(G);
  return (
    active?.playerId !== undefined &&
    uniqueIndices.size === indices.length &&
    indices.every((index) => validIndices.has(index)) &&
    indices.length >= min &&
    indices.length <= max
  );
}

function getCurrentDrawChoiceAction(G: GameState): DrawAction | undefined {
  const active = G.activeResolution;
  const prompt = active?.drawChoice;
  const action = active?.ability?.actions?.[prompt?.actionIndex ?? -1];
  return action?.type === 'draw' && action.drawChoice ? (action as DrawAction) : undefined;
}

function isDrawChoiceSubmissionValid(G: GameState, playerID: string, count: number): boolean {
  const active = G.activeResolution;
  const prompt = active?.drawChoice;
  return (
    !!active &&
    !!prompt &&
    playerID === prompt.decisionOwnerId &&
    active.actionIndex === prompt.actionIndex &&
    !!getCurrentDrawChoiceAction(G) &&
    Number.isInteger(count) &&
    count >= prompt.min &&
    count <= prompt.max
  );
}

export const orchestration = {
  skipAbility: (G: GameState, playerID: string, expectedDecision?: ResolutionDecisionToken) => {
    if (!matchesRequiredActiveResolutionDecision(G, expectedDecision)) return INVALID_MOVE;
    if (G.activeResolution?.pendingBpReferenceDecision) {
      if (!resolveBpReferenceDecision(G, playerID, false)) return INVALID_MOVE;
      return resolvePendingAbilityQueue(G, playerID);
    }
    if (G.activeResolution?.pendingHandToSidelineEnergyDecision) {
      if (!resolveHandToSidelineEnergyDecision(G, playerID, false)) return INVALID_MOVE;
      return continueAfterHandToSidelineEnergyDecision(G, playerID);
    }
    const result = skipPendingAbility(G);
    if (result === INVALID_MOVE) return INVALID_MOVE;

    return resolvePendingAbilityQueue(G, playerID);
  },

  cancelPlay: (G: GameState, playerID: string, expectedDecision?: ResolutionDecisionToken) => {
    const validDecision = G.pendingPrePlayEvent
      ? matchesRequiredActiveResolutionDecision(G, expectedDecision)
      : matchesPendingPlacementDecision(G, expectedDecision);
    if (!validDecision) return INVALID_MOVE;
    return cancelPendingPlayCard(G, playerID);
  },

  choosePlacement: (
    G: GameState,
    playerID: string,
    placement: 'frontLine' | 'energyLine',
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    if (!matchesPendingPlacementDecision(G, expectedDecision)) return INVALID_MOVE;
    const res = resolveCardPlacement(G, playerID, placement);
    return res;
  },

  resolveNextAbility: (
    G: GameState,
    playerID: string,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    if (isPendingPlayPlacementRequired(G, playerID)) return INVALID_MOVE;
    // Starting the next queued ability is mechanical and has no current
    // decision to guard. Continuing an already-present interactive resolution
    // must match its durable token.
    if (G.activeResolution && !matchesRequiredActiveResolutionDecision(G, expectedDecision))
      return INVALID_MOVE;
    if (
      G.activeResolution?.pendingBpReferenceDecision &&
      !resolveBpReferenceDecision(G, playerID, true)
    )
      return INVALID_MOVE;
    if (!resolveAcceptedHandToSidelineDecision(G, playerID)) return INVALID_MOVE;
    if (G.activeResolution?.handToSidelineEnergyProfiles) {
      return continueAfterHandToSidelineEnergyDecision(G, playerID);
    }
    return resolvePendingAbilityQueue(G, playerID);
  },

  confirmAbilityTargets: (
    G: GameState,
    playerID: string,
    expectedDecision?: ResolutionDecisionToken,
  ): ResolutionResult | typeof INVALID_MOVE => {
    if (isAwaitingLifeRaidUse(G)) return INVALID_MOVE;
    const validDecision =
      G.pendingPrePlayEvent || G.activeResolution?.replacementProvenance
        ? matchesRequiredActiveResolutionDecision(G, expectedDecision)
        : matchesActiveResolutionDecision(G, expectedDecision);
    if (!validDecision) return INVALID_MOVE;
    const result = orchestrateConfirmAbilityTargets(G, playerID);

    if (result.status === 'INVALID') return INVALID_MOVE;
    if (result.status === 'WAITING_FOR_INPUT') {
      return toWaitingResult(result, playerID);
    }

    if (result.status === 'CONTINUE') {
      const resolverPlayerId = getContinueResolverPlayerId(G, result.playerId, playerID);
      return resolvePendingAbilityQueue(G, resolverPlayerId, result.initialCount);
    }
    return {
      status: 'COMPLETE',
      playerId: playerID,
    };
  },

  confirmLineMoveSelection: (
    G: GameState,
    playerID: string,
    args: ConfirmLineMoveSelectionArgs,
    expectedDecision?: ResolutionDecisionToken,
  ): ResolutionResult | typeof INVALID_MOVE => {
    if (!matchesRequiredActiveResolutionDecision(G, expectedDecision)) return INVALID_MOVE;
    if (!applyLineMoveSelection(G, args)) return INVALID_MOVE;
    return orchestration.confirmAbilityTargets(
      G,
      G.activeResolution!.playerId ?? playerID,
      expectedDecision,
    );
  },

  selectTargetAndChoosePlacement: (
    G: GameState,
    playerID: string,
    targetId: string,
    placement: 'frontLine' | 'energyLine',
    expectedDecision?: ResolutionDecisionToken,
  ): ResolutionResult | 'NEEDS_REPLACEMENT' | typeof INVALID_MOVE => {
    if (!matchesRequiredActiveResolutionDecision(G, expectedDecision)) return INVALID_MOVE;
    if (selectAbilityTarget(G, targetId, expectedDecision) === INVALID_MOVE) return INVALID_MOVE;

    const selectedDecision = G.activeResolution?.resolutionDecision;
    if (!selectedDecision) return INVALID_MOVE;
    const confirmation = orchestration.confirmAbilityTargets(G, playerID, selectedDecision);
    if (confirmation === INVALID_MOVE || !G.pendingPlayCard?.resolutionDecision) {
      return INVALID_MOVE;
    }

    return orchestration.choosePlacement(
      G,
      playerID,
      placement,
      G.pendingPlayCard.resolutionDecision,
    );
  },

  setLineMoveOutcome: (
    G: GameState,
    outcome: LineMoveOutcome,
    expectedDecision?: ResolutionDecisionToken,
  ) => setPendingLineMoveOutcome(G, outcome, expectedDecision),

  selectAndPlayCard: (
    G: GameState,
    playerID: string,
    cardId: string,
    placement: 'frontLine' | 'energyLine',
    mode?: 'play' | 'raid',
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    if (!matchesRequiredActiveResolutionDecision(G, expectedDecision)) return INVALID_MOVE;
    const resolverPlayerId =
      G.pendingPlayCard?.playerId || G.activeResolution?.playerId || playerID;
    const result = mode
      ? executeSelectAndPlayCard(G, resolverPlayerId, cardId, placement, mode)
      : executeSelectAndPlayCard(G, resolverPlayerId, cardId, placement);
    if (typeof result === 'object' && 'status' in result) {
      if (result.status === 'INVALID') return INVALID_MOVE;
      return result;
    }
    return resolvePendingAbilityQueue(G, resolverPlayerId, result);
  },

  raidTarget: (
    G: GameState,
    playerID: string,
    targetId: string,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    if (
      !G.pendingPlayCard?.isRaid &&
      !matchesRequiredActiveResolutionDecision(G, expectedDecision)
    ) {
      return INVALID_MOVE;
    }
    if (!isActiveRaidTargetAllowed(G, targetId)) return INVALID_MOVE;
    const resolverPlayerId = G.activeResolution?.playerId || playerID;
    const res = orchestrateRaidTarget(G, resolverPlayerId, targetId, playerID, expectedDecision);
    return res;
  },

  declineRaidTrigger: (
    G: GameState,
    playerID: string,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    if (!matchesRequiredActiveResolutionDecision(G, expectedDecision)) return INVALID_MOVE;
    const result = declineRaidTrigger(G, playerID);
    if (result === INVALID_MOVE) return INVALID_MOVE;

    return resolvePendingAbilityQueue(G, playerID);
  },

  pickAbilityTarget: (
    G: GameState,
    targetId: string,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    return expectedDecision
      ? selectAbilityTarget(G, targetId, expectedDecision)
      : selectAbilityTarget(G, targetId);
  },

  clearAbilityTargets: (G: GameState, expectedDecision?: ResolutionDecisionToken) =>
    clearAbilityTargets(G, expectedDecision),

  pickChoice: (
    G: GameState,
    playerID: string,
    choiceId: string,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const result = expectedDecision
      ? selectAbilityChoice(G, choiceId, expectedDecision)
      : selectAbilityChoice(G, choiceId);
    if (result === INVALID_MOVE) return INVALID_MOVE;

    if ('status' in result) return result;

    if (
      G.activeResolution?.pendingDamagePacket?.kind !== undefined &&
      G.activeResolution.pendingDamagePacket.kind !== 'direct'
    ) {
      return EffectResolver.resolveCombatState(G, {
        playerId: G.combatState.attackerId ?? playerID,
      });
    }

    return resolvePendingAbilityQueue(G, playerID, result.initialCount);
  },

  submitScalarChoice: (
    G: GameState,
    playerID: string,
    value: number,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const active = G.activeResolution;
    const choice = active?.scalarChoice;
    if (
      !active ||
      !matchesRequiredActiveResolutionDecision(G, expectedDecision) ||
      !choice ||
      scalarChoiceOwner(active) !== playerID ||
      !isScalarChoiceValid(choice, value)
    ) {
      return INVALID_MOVE;
    }

    if (choice.energyComparison) {
      return resumeEnergyComparison(G, active, choice.energyComparison.lookId, playerID, value);
    }
    const count = saveScalarChoice(active, choice, value);
    if (count === undefined) return INVALID_MOVE;

    active.scalarChoice = undefined;
    active.actionIndex = (active.actionIndex ?? 0) + 1;
    return resolvePendingAbilityQueue(G, playerID, count);
  },

  submitApSelection: (
    G: GameState,
    playerID: string,
    indices: number[],
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const active = G.activeResolution;
    if (
      !active ||
      !matchesRequiredActiveResolutionDecision(G, expectedDecision) ||
      active.playerId !== playerID ||
      !areApIndicesValid(G, indices)
    ) {
      return INVALID_MOVE;
    }

    active.selectedApIndices = [...indices];
    return resolvePendingAbilityQueue(G, playerID, indices.length);
  },
  confirmApRestand,
  submitDrawChoice: (
    G: GameState,
    playerID: string,
    count: number,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    const active = G.activeResolution;
    const prompt = active?.drawChoice;
    const action = getCurrentDrawChoiceAction(G);
    if (
      !active ||
      !matchesRequiredActiveResolutionDecision(G, expectedDecision) ||
      !prompt ||
      !action ||
      !isDrawChoiceSubmissionValid(G, playerID, count)
    ) {
      return INVALID_MOVE;
    }

    const resolverPlayerId = prompt.resolverPlayerId;
    const actualDrawn = executeAbilityDraw(G, prompt.targetPlayerId, action, count, {
      cardId: prompt.sourceCardId,
      abilityId: prompt.abilityId,
      controllerId: prompt.sourceControllerId,
    });
    active.drawChoice = undefined;
    active.lastActionResultCount = actualDrawn;
    if (active.actionIndex === prompt.actionIndex) {
      active.actionIndex = prompt.actionIndex + 1;
    }

    return resolvePendingAbilityQueue(G, resolverPlayerId, actualDrawn);
  },

  replaceCard: (G: GameState, targetId: string, expectedDecision?: ResolutionDecisionToken) => {
    const res = replaceFieldCard(G, targetId, expectedDecision);
    return res;
  },

  cancelReplacement: (G: GameState, expectedDecision?: ResolutionDecisionToken) => {
    return cancelFieldReplacement(G, expectedDecision);
  },

  acceptMoveReplacement: (
    G: GameState,
    playerID: string,
    cardId: string,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    return acceptMoveReplacement(G, playerID, cardId, expectedDecision);
  },

  declineMoveReplacement: (
    G: GameState,
    playerID: string,
    expectedDecision?: ResolutionDecisionToken,
  ) => {
    return declineMoveReplacement(G, playerID, expectedDecision);
  },
};

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CardAbility } from '@core-types';
import { INVALID_MOVE } from 'boardgame.io/core';
import { createTestCard, createTestGameState } from '../test/factories';
import { queueNextPendingSavedResultPlay } from '../actions/saveActionResult';
import { orchestration } from './ability';
import * as effectResolver from '../effectResolver';

vi.mock('../effectResolver', async () => {
  const actual = await vi.importActual<typeof import('../effectResolver')>('../effectResolver');
  return {
    ...actual,
    resolvePendingAbilityQueue: vi.fn(),
    executeSelectAndPlayCard: vi.fn(),
    skipPendingAbility: vi.fn(),
    selectAbilityTarget: vi.fn(),
    selectAbilityChoice: vi.fn(),
    orchestrateConfirmAbilityTargets: vi.fn(),
    orchestrateRaidTarget: vi.fn(),
    declineRaidTrigger: vi.fn(),
    resolveCardPlacement: vi.fn(),
    cancelPendingPlayCard: vi.fn(),
    replaceFieldCard: vi.fn(),
  };
});

describe('ability orchestration moves', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('skipAbility should call skipPendingAbility and resolve queue', () => {
    const G = createTestGameState({
      stage: 'resolveAbilities',
      activeResolution: {
        playerId: '0',
        resolutionDecision: { decisionId: 'optional-skip', revision: 0 },
      },
    });
    vi.mocked(effectResolver.skipPendingAbility).mockReturnValue({ skipped: true });
    vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const result = orchestration.skipAbility(G, '0', { decisionId: 'optional-skip', revision: 0 });

    expect(effectResolver.skipPendingAbility).toHaveBeenCalledWith(G);
    expect(effectResolver.resolvePendingAbilityQueue).toHaveBeenCalledWith(G, '0');
    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
  });

  it('skipAbility should return INVALID_MOVE if skipPendingAbility fails', () => {
    const G = createTestGameState({
      stage: 'resolveAbilities',
      activeResolution: {
        playerId: '0',
        resolutionDecision: { decisionId: 'optional-skip', revision: 0 },
      },
    });
    vi.mocked(effectResolver.skipPendingAbility).mockReturnValue(INVALID_MOVE);

    const result = orchestration.skipAbility(G, '0', { decisionId: 'optional-skip', revision: 0 });

    expect(result).toBe(INVALID_MOVE);
    expect(effectResolver.resolvePendingAbilityQueue).not.toHaveBeenCalled();
  });

  it('choosePlacement should call resolveCardPlacement', () => {
    const G = createTestGameState();
    G.pendingPlayCard = {
      cardId: 'card-1',
      playerId: '0',
      resting: false,
      resolutionDecision: { decisionId: 'placement-decision', revision: 0 },
    };
    vi.mocked(effectResolver.resolveCardPlacement).mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const result = orchestration.choosePlacement(G, '0', 'frontLine', {
      decisionId: 'placement-decision',
      revision: 0,
    });

    expect(effectResolver.resolveCardPlacement).toHaveBeenCalledWith(G, '0', 'frontLine');
    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
  });

  it('resolveNextAbility should call resolvePendingAbilityQueue', () => {
    const G = createTestGameState({
      stage: 'resolveAbilities',
      activeResolution: {
        playerId: '0',
        resolutionDecision: { decisionId: 'optional-use', revision: 0 },
      },
    });
    vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const result = orchestration.resolveNextAbility(G, '0', {
      decisionId: 'optional-use',
      revision: 0,
    });

    expect(effectResolver.resolvePendingAbilityQueue).toHaveBeenCalledWith(G, '0');
    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
  });

  it('confirmAbilityTargets should handle WAITING_FOR_INPUT', () => {
    const G = createTestGameState();
    G.stage = 'pickAbilityTarget';
    vi.mocked(effectResolver.orchestrateConfirmAbilityTargets).mockReturnValue({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '0',
    });

    const result = orchestration.confirmAbilityTargets(G, '0');

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      playerId: '0',
      stage: 'pickAbilityTarget',
    });
  });

  it('rejects a replacement-provenance confirmation without its current decision token', () => {
    const G = createTestGameState({ stage: 'pickAbilityTarget' });
    G.activeResolution = {
      playerId: '0',
      targets: [],
      replacementProvenance: {
        family: 'triggerSubstitution',
        decisionId: 'replacement-decision',
        revision: 4,
        ownerId: '0',
        equivalenceGroupId: 'replacement-group',
        selectedChoiceId: 'replacement-choice',
      },
    };

    expect(orchestration.confirmAbilityTargets(G, '0')).toBe(INVALID_MOVE);
    expect(effectResolver.orchestrateConfirmAbilityTargets).not.toHaveBeenCalled();
  });

  it('confirmAbilityTargets should preserve a resolver stage change', () => {
    const G = createTestGameState();
    G.stage = 'pickAbilityTarget';
    vi.mocked(effectResolver.orchestrateConfirmAbilityTargets).mockReturnValue({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickRaidTarget',
      playerId: '0',
    });

    const result = orchestration.confirmAbilityTargets(G, '0');

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      playerId: '0',
      stage: 'pickRaidTarget',
    });
  });

  it('confirmAbilityTargets should preserve the resolver player from WAITING_FOR_INPUT results', () => {
    const G = createTestGameState();
    G.stage = 'pickAbilityTarget';
    vi.mocked(effectResolver.orchestrateConfirmAbilityTargets).mockReturnValue({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '1',
    });

    const result = orchestration.confirmAbilityTargets(G, '0');

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      playerId: '1',
      stage: 'pickAbilityTarget',
    });
  });

  it('confirmAbilityTargets should handle CONTINUE and resolve queue', () => {
    const G = createTestGameState();
    vi.mocked(effectResolver.orchestrateConfirmAbilityTargets).mockReturnValue({
      status: 'CONTINUE',
      initialCount: 5,
    });
    vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const result = orchestration.confirmAbilityTargets(G, '0');

    expect(effectResolver.resolvePendingAbilityQueue).toHaveBeenCalledWith(G, '0', 5);
    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
  });

  it('confirmAbilityTargets should continue the queue with the active resolution player', () => {
    const G = createTestGameState();
    G.activeResolution = {
      playerId: '1',
      ability: {
        id: 'ability-1',
        timing: 'onTrigger',
        actions: [],
      } as CardAbility,
    };
    vi.mocked(effectResolver.orchestrateConfirmAbilityTargets).mockReturnValue({
      status: 'CONTINUE',
      initialCount: 5,
    });
    vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValue({
      status: 'COMPLETE',
      playerId: '1',
    });

    const result = orchestration.confirmAbilityTargets(G, '0');

    expect(effectResolver.resolvePendingAbilityQueue).toHaveBeenCalledWith(G, '1', 5);
    expect(result).toEqual({ status: 'COMPLETE', playerId: '1' });
  });

  it('confirmAbilityTargets should return INVALID_MOVE on status INVALID', () => {
    const G = createTestGameState();
    vi.mocked(effectResolver.orchestrateConfirmAbilityTargets).mockReturnValue({
      status: 'INVALID',
    });

    const result = orchestration.confirmAbilityTargets(G, '0');

    expect(result).toBe(INVALID_MOVE);
  });

  it('selectAndPlayCard should call execute and resolve', () => {
    const G = createTestGameState();
    G.activeResolution = {
      playerId: '0',
      resolutionDecision: { decisionId: 'play-decision', revision: 0 },
      ability: { id: 'ability-1', timing: 'onPlayed', actions: [] } as CardAbility,
    };
    vi.mocked(effectResolver.executeSelectAndPlayCard).mockReturnValue(2);
    vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const result = orchestration.selectAndPlayCard(G, '0', 'card-1', 'energyLine', undefined, {
      decisionId: 'play-decision',
      revision: 0,
    });

    expect(effectResolver.executeSelectAndPlayCard).toHaveBeenCalledWith(
      G,
      '0',
      'card-1',
      'energyLine',
    );
    expect(effectResolver.resolvePendingAbilityQueue).toHaveBeenCalledWith(G, '0', 2);
    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
  });

  it('selectAndPlayCard should map an invalid resolver result to INVALID_MOVE', () => {
    const G = createTestGameState({
      activeResolution: {
        playerId: '0',
        resolutionDecision: { decisionId: 'invalid-play-decision', revision: 0 },
        ability: { id: 'ability-1', timing: 'onPlayed', actions: [] } as CardAbility,
      },
    });
    vi.mocked(effectResolver.executeSelectAndPlayCard).mockReturnValue({
      status: 'INVALID',
      playerId: '0',
    });

    const result = orchestration.selectAndPlayCard(G, '0', 'card-1', 'frontLine', undefined, {
      decisionId: 'invalid-play-decision',
      revision: 0,
    });

    expect(result).toBe(INVALID_MOVE);
    expect(effectResolver.resolvePendingAbilityQueue).not.toHaveBeenCalled();
  });

  it('selectAndPlayCard should resolve against the active resolution player', () => {
    const G = createTestGameState();
    G.activeResolution = {
      playerId: '1',
      resolutionDecision: { decisionId: 'owned-play-decision', revision: 2 },
      ability: {
        id: 'ability-1',
        timing: 'onTrigger',
        actions: [],
      } as CardAbility,
    };
    vi.mocked(effectResolver.executeSelectAndPlayCard).mockReturnValue(2);
    vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValue({
      status: 'COMPLETE',
      playerId: '1',
    });

    const result = orchestration.selectAndPlayCard(G, '0', 'card-1', 'frontLine', undefined, {
      decisionId: 'owned-play-decision',
      revision: 2,
    });

    expect(effectResolver.executeSelectAndPlayCard).toHaveBeenCalledWith(
      G,
      '1',
      'card-1',
      'frontLine',
    );
    expect(effectResolver.resolvePendingAbilityQueue).toHaveBeenCalledWith(G, '1', 2);
    expect(result).toEqual({ status: 'COMPLETE', playerId: '1' });
  });

  it('selectAndPlayCard should pass an explicit Raid mode when provided', () => {
    const G = createTestGameState();
    G.activeResolution = {
      playerId: '0',
      resolutionDecision: { decisionId: 'raid-play-decision', revision: 1 },
      ability: { id: 'ability-1', timing: 'onPlayed', actions: [] } as CardAbility,
    };
    const waiting = {
      status: 'WAITING_FOR_INPUT',
      stage: 'pickRaidTarget',
      playerId: '0',
    } as const;
    vi.mocked(effectResolver.executeSelectAndPlayCard).mockReturnValue(waiting);

    const result = orchestration.selectAndPlayCard(G, '0', 'card-1', 'frontLine', 'raid', {
      decisionId: 'raid-play-decision',
      revision: 1,
    });

    expect(effectResolver.executeSelectAndPlayCard).toHaveBeenCalledWith(
      G,
      '0',
      'card-1',
      'frontLine',
      'raid',
    );
    expect(effectResolver.resolvePendingAbilityQueue).not.toHaveBeenCalled();
    expect(result).toEqual(waiting);
  });

  it('cancelPlay should cancel a pending play card', () => {
    const G = createTestGameState();
    G.pendingPlayCard = {
      cardId: 'card-1',
      playerId: '1',
      resting: false,
      resolutionDecision: { decisionId: 'placement-decision', revision: 0 },
    };
    vi.mocked(effectResolver.cancelPendingPlayCard).mockReturnValue({
      status: 'COMPLETE',
      playerId: '1',
    });

    const result = orchestration.cancelPlay(G, '0', {
      decisionId: 'placement-decision',
      revision: 0,
    });

    expect(effectResolver.cancelPendingPlayCard).toHaveBeenCalledWith(G, '0');
    expect(effectResolver.skipPendingAbility).not.toHaveBeenCalled();
    expect(result).toEqual({ status: 'COMPLETE', playerId: '1' });
  });

  it('raidTarget rejects when there is no Raid decision', () => {
    const G = createTestGameState();
    vi.mocked(effectResolver.orchestrateRaidTarget).mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const result = orchestration.raidTarget(G, '0', 'target-1');

    expect(effectResolver.orchestrateRaidTarget).not.toHaveBeenCalled();
    expect(result).toBe(INVALID_MOVE);
  });

  it('raidTarget requires the active resolution decision token', () => {
    const G = createTestGameState({
      stage: 'pickAbilityTarget',
      activeResolution: {
        playerId: '0',
        resolutionDecision: { decisionId: 'active-raid', revision: 2 },
        validTargets: ['target-1'],
        ability: {
          id: 'legacy-raid',
          timing: 'onTrigger',
          triggerType: 'raid',
          actions: [
            {
              type: 'raid',
              target: 'choice',
              restrictions: { matchesRaidSource: true, zones: ['frontLine'] },
            },
          ],
        },
      },
    });

    const initial = structuredClone(G);
    expect(orchestration.raidTarget(G, '0', 'target-1')).toBe(INVALID_MOVE);
    expect(G).toEqual(initial);
    expect(effectResolver.orchestrateRaidTarget).not.toHaveBeenCalled();
    const staleBefore = structuredClone(G);
    expect(
      orchestration.raidTarget(G, '0', 'target-1', {
        decisionId: 'active-raid',
        revision: 1,
      }),
    ).toBe(INVALID_MOVE);
    expect(G).toEqual(staleBefore);
    expect(effectResolver.orchestrateRaidTarget).not.toHaveBeenCalled();
    expect(
      orchestration.raidTarget(G, '0', 'target-1', {
        decisionId: 'active-raid',
        revision: 2,
      }),
    ).toEqual({ status: 'COMPLETE', playerId: '0' });
  });

  it('raidTarget rejects an active base outside valid targets', () => {
    const G = createTestGameState({
      stage: 'pickAbilityTarget',
      activeResolution: {
        playerId: '0',
        resolutionDecision: { decisionId: 'active-raid', revision: 2 },
        validTargets: ['allowed-base'],
        ability: {
          id: 'raid',
          timing: 'onTrigger',
          triggerType: 'raid',
          actions: [
            {
              type: 'raid',
              target: 'choice',
              restrictions: { matchesRaidSource: true, zones: ['frontLine'] },
            },
          ],
        },
      },
    });

    expect(
      orchestration.raidTarget(G, '0', 'forbidden-base', {
        decisionId: 'active-raid',
        revision: 2,
      }),
    ).toBe(INVALID_MOVE);
    expect(effectResolver.orchestrateRaidTarget).not.toHaveBeenCalled();
  });

  it('raidTarget forwards the pending Raid token for orchestrator validation', () => {
    const G = createTestGameState({
      stage: 'pickRaidTarget',
      pendingPlayCard: {
        cardId: 'raid-card',
        playerId: '0',
        resting: false,
        isRaid: true,
        resolutionDecision: { decisionId: 'pending-raid', revision: 1 },
      },
    });

    expect(
      orchestration.raidTarget(G, '0', 'target-1', {
        decisionId: 'pending-raid',
        revision: 1,
      }),
    ).toEqual({ status: 'COMPLETE', playerId: '0' });
    expect(effectResolver.orchestrateRaidTarget).toHaveBeenCalledWith(G, '0', 'target-1', '0', {
      decisionId: 'pending-raid',
      revision: 1,
    });
  });

  it('declineRaidTrigger should decline and resolve the queue', () => {
    const G = createTestGameState();
    G.activeResolution = {
      playerId: '0',
      resolutionDecision: { decisionId: 'decline-decision', revision: 1 },
      ability: { id: 'raid-trigger', timing: 'onTrigger', actions: [] } as CardAbility,
    };
    vi.mocked(effectResolver.declineRaidTrigger).mockReturnValue({ declined: true });
    vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const result = orchestration.declineRaidTrigger(G, '0', {
      decisionId: 'decline-decision',
      revision: 1,
    });

    expect(effectResolver.declineRaidTrigger).toHaveBeenCalledWith(G, '0');
    expect(effectResolver.resolvePendingAbilityQueue).toHaveBeenCalledWith(G, '0');
    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
  });

  it('pickAbilityTarget should call selectAbilityTarget', () => {
    const G = createTestGameState();
    orchestration.pickAbilityTarget(G, 'target-1');
    expect(effectResolver.selectAbilityTarget).toHaveBeenCalledWith(G, 'target-1');
  });

  it('pickChoice should call selectAbilityChoice and resolve', () => {
    const G = createTestGameState();
    vi.mocked(effectResolver.selectAbilityChoice).mockReturnValue({ initialCount: 3 });
    vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const result = orchestration.pickChoice(G, '0', 'choice-1');

    expect(effectResolver.selectAbilityChoice).toHaveBeenCalledWith(G, 'choice-1');
    expect(effectResolver.resolvePendingAbilityQueue).toHaveBeenCalledWith(G, '0', 3);
    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
  });

  it('pickChoice should resolve costed choices through the queue', () => {
    const G = createTestGameState();
    G.activeResolution = {
      ability: {
        id: 'ability-1',
        timing: 'onAttack',
        actions: [],
        choices: [
          {
            id: 'choice-1',
            description: 'pay cost',
            cost: { ap: 1 },
            actions: [],
          },
        ],
      } as CardAbility,
      sourceCardId: 'source-1',
      playerId: '0',
      phase: 'CHOOSING_BRANCH',
    };

    vi.mocked(effectResolver.selectAbilityChoice).mockReturnValue({ initialCount: 0 });
    vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValue({
      status: 'WAITING_FOR_INPUT',
      playerId: '0',
      stage: 'pickAbilityTarget',
    });

    const result = orchestration.pickChoice(G, '0', 'choice-1');

    expect(effectResolver.selectAbilityChoice).toHaveBeenCalledWith(G, 'choice-1');
    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      playerId: '0',
      stage: 'pickAbilityTarget',
    });
  });

  it('replaceCard should call replaceFieldCard', () => {
    const G = createTestGameState();
    vi.mocked(effectResolver.replaceFieldCard).mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const result = orchestration.replaceCard(G, 'target-1');

    expect(effectResolver.replaceFieldCard).toHaveBeenCalledWith(G, 'target-1', undefined);
    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
  });

  it('rejects a stale line-move confirmation when an identical decision replaces it', () => {
    const G = createTestGameState({ stage: 'pickAbilityTarget' });
    G.activeResolution = {
      playerId: '0',
      targets: ['source-1'],
      resolutionDecision: { decisionId: 'line-decision-b', revision: 0 },
    };
    const args = { selectedSourceIds: ['source-1'], outcomes: [] };
    const before = structuredClone(G);

    expect(
      orchestration.confirmLineMoveSelection(G, '0', args, {
        decisionId: 'line-decision-a',
        revision: 0,
      }),
    ).toBe(INVALID_MOVE);
    expect(G).toEqual(before);
    expect(effectResolver.orchestrateConfirmAbilityTargets).not.toHaveBeenCalled();

    vi.mocked(effectResolver.orchestrateConfirmAbilityTargets).mockReturnValue({
      status: 'INVALID',
    });
    orchestration.confirmLineMoveSelection(G, '0', args, {
      decisionId: 'line-decision-b',
      revision: 0,
    });
    expect(effectResolver.orchestrateConfirmAbilityTargets).toHaveBeenCalledOnce();
  });

  it('rejects missing line-move decision state and caller token without mutation', () => {
    const G = createTestGameState({ stage: 'pickAbilityTarget' });
    G.activeResolution = { playerId: '0', targets: [], lineMoveOutcomes: [] };
    const before = structuredClone(G);
    expect(
      orchestration.confirmLineMoveSelection(G, '0', {
        selectedSourceIds: ['source-1'],
        outcomes: [{ sourceId: 'source-1', kind: 'move' }],
      }),
    ).toBe(INVALID_MOVE);
    expect(G).toEqual(before);
  });

  it('stores guarded line-move outcomes as reconstructible decision state', () => {
    const G = createTestGameState({ stage: 'pickAbilityTarget' });
    G.activeResolution = {
      playerId: '0',
      actionIndex: 0,
      targets: ['source-1'],
      lineMoveOutcomes: [],
      ability: {
        id: 'line-move',
        timing: 'onPlayed',
        actions: [{ type: 'lineMove', target: 'choice', mode: 'moveOrSwap' }],
      } as CardAbility,
      resolutionDecision: { decisionId: 'line-outcome', revision: 2 },
    };

    expect(
      orchestration.setLineMoveOutcome(
        G,
        {
          sourceId: 'source-1',
          kind: 'move',
        },
        { decisionId: 'line-outcome', revision: 2 },
      ),
    ).not.toBe(INVALID_MOVE);
    expect(G.activeResolution.lineMoveOutcomes).toEqual([{ sourceId: 'source-1', kind: 'move' }]);
    expect(G.activeResolution.resolutionDecision).toEqual({
      decisionId: 'line-outcome',
      revision: 3,
    });

    const before = structuredClone(G);
    expect(
      orchestration.setLineMoveOutcome(
        G,
        {
          sourceId: 'source-1',
          kind: 'swap',
          partnerId: 'partner-1',
        },
        { decisionId: 'line-outcome', revision: 2 },
      ),
    ).toBe(INVALID_MOVE);
    expect(G).toEqual(before);
  });

  it('rejects a line-move confirmation that differs from stored inline outcomes', () => {
    const G = createTestGameState({ stage: 'pickAbilityTarget' });
    G.activeResolution = {
      playerId: '0',
      targets: ['source-1'],
      lineMoveOutcomes: [{ sourceId: 'source-1', kind: 'move' }],
      resolutionDecision: { decisionId: 'line-confirm', revision: 5 },
    };
    const before = structuredClone(G);

    expect(
      orchestration.confirmLineMoveSelection(
        G,
        '0',
        {
          selectedSourceIds: ['source-1'],
          outcomes: [{ sourceId: 'source-1', kind: 'swap', partnerId: 'partner-1' }],
        },
        { decisionId: 'line-confirm', revision: 5 },
      ),
    ).toBe(INVALID_MOVE);
    expect(G).toEqual(before);
    expect(effectResolver.orchestrateConfirmAbilityTargets).not.toHaveBeenCalled();
  });

  it('rejects stale and missing pre-play confirmations without mutation', () => {
    const G = createTestGameState({ stage: 'pickAbilityTarget' });
    G.pendingPrePlayEvent = {
      cardId: 'event',
      playerId: '0',
      targetZone: 'frontLine',
      sourceZone: 'hand',
      kind: 'targetSelection',
    };
    G.activeResolution = {
      playerId: '0',
      targets: ['target'],
      resolutionDecision: { decisionId: 'pre-play-decision-b', revision: 0 },
    };
    const before = structuredClone(G);
    expect(
      orchestration.confirmAbilityTargets(G, '0', {
        decisionId: 'pre-play-decision-a',
        revision: 0,
      }),
    ).toBe(INVALID_MOVE);
    expect(G).toEqual(before);
    expect(effectResolver.orchestrateConfirmAbilityTargets).not.toHaveBeenCalled();
    G.activeResolution.resolutionDecision = undefined;
    const missingBefore = structuredClone(G);
    expect(orchestration.confirmAbilityTargets(G, '0')).toBe(INVALID_MOVE);
    expect(G).toEqual(missingBefore);
    expect(effectResolver.orchestrateConfirmAbilityTargets).not.toHaveBeenCalled();
  });

  it('rejects stale scalar input when an identical prompt is replaced', () => {
    const G = createTestGameState({ stage: 'chooseScalar' });
    G.activeResolution = {
      playerId: '0',
      actionIndex: 0,
      scalarChoice: { resultKey: 'chosen', min: 1, max: 1 },
      resolutionDecision: { decisionId: 'scalar-decision-b', revision: 0 },
    };

    const before = structuredClone(G);
    expect(
      orchestration.submitScalarChoice(G, '0', 1, {
        decisionId: 'scalar-decision-a',
        revision: 0,
      }),
    ).toBe(INVALID_MOVE);
    expect(G).toEqual(before);

    G.activeResolution.resolutionDecision = undefined;
    const missingBefore = structuredClone(G);
    expect(orchestration.submitScalarChoice(G, '0', 1)).toBe(INVALID_MOVE);
    expect(G).toEqual(missingBefore);
    G.activeResolution.resolutionDecision = { decisionId: 'scalar-decision-b', revision: 0 };

    vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });
    expect(
      orchestration.submitScalarChoice(G, '0', 1, {
        decisionId: 'scalar-decision-b',
        revision: 0,
      }),
    ).not.toBe(INVALID_MOVE);
  });

  it('resumes a scalar decision with the explicit zero instead of the previous count', () => {
    const G = createTestGameState({ stage: 'chooseScalar' });
    const token = { decisionId: 'zero-scalar', revision: 0 };
    G.activeResolution = {
      playerId: '0',
      actionIndex: 0,
      lastActionResultCount: 2,
      scalarChoice: { resultKey: 'mill', options: [0, 1] },
      resolutionDecision: token,
    };
    vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    expect(orchestration.submitScalarChoice(G, '0', 0, token)).not.toBe(INVALID_MOVE);
    expect(G.activeResolution.lastActionResultCount).toBe(0);
    expect(G.activeResolution.savedScalarResults).toEqual({ mill: 0 });
    expect(effectResolver.resolvePendingAbilityQueue).toHaveBeenLastCalledWith(G, '0', 0);
  });

  it('rejects stale and missing AP decisions without mutation', () => {
    const G = createTestGameState({ stage: 'pickApTarget' });
    G.activeResolution = {
      playerId: '0',
      actionIndex: 0,
      validApIndices: [0],
      selectedApIndices: [],
      ability: {
        id: 'ap',
        timing: 'onPlayed',
        actions: [{ type: 'restandAp', count: 1 }],
      } as CardAbility,
      resolutionDecision: { decisionId: 'ap-decision-b', revision: 0 },
    };
    const before = structuredClone(G);
    expect(
      orchestration.submitApSelection(G, '0', [0], { decisionId: 'ap-decision-a', revision: 0 }),
    ).toBe(INVALID_MOVE);
    expect(G).toEqual(before);
    G.activeResolution.resolutionDecision = undefined;
    const missingBefore = structuredClone(G);
    expect(orchestration.submitApSelection(G, '0', [0])).toBe(INVALID_MOVE);
    expect(G).toEqual(missingBefore);
  });

  it('rejects stale and missing pending-placement choose/cancel callbacks without mutation', () => {
    for (const operation of ['choose', 'cancel'] as const) {
      const G = createTestGameState({ stage: 'resolveAbilities' });
      G.pendingPlayCard = {
        cardId: 'card-1',
        playerId: '0',
        resting: false,
        resolutionDecision: { decisionId: 'placement-decision-b', revision: 0 },
      };
      const before = structuredClone(G);
      const stale =
        operation === 'choose'
          ? orchestration.choosePlacement(G, '0', 'frontLine', {
              decisionId: 'placement-decision-a',
              revision: 0,
            })
          : orchestration.cancelPlay(G, '0', { decisionId: 'placement-decision-a', revision: 0 });
      expect(stale).toBe(INVALID_MOVE);
      expect(G).toEqual(before);
      G.pendingPlayCard.resolutionDecision = undefined;
      const missingBefore = structuredClone(G);
      const missing =
        operation === 'choose'
          ? orchestration.choosePlacement(G, '0', 'frontLine')
          : orchestration.cancelPlay(G, '0');
      expect(missing).toBe(INVALID_MOVE);
      expect(G).toEqual(missingBefore);
    }
  });

  it('rejects card A placement callbacks after a saved-result play advances to card B', () => {
    for (const operation of ['choose', 'cancel'] as const) {
      const G = createTestGameState({ stage: 'resolveAbilities' });
      const cardADecision = { decisionId: 'placement-card-a', revision: 0 };
      G.pendingPlayCard = {
        cardId: 'card-a',
        playerId: '0',
        resting: false,
        remainingCardIds: ['card-b'],
        resolutionDecision: cardADecision,
      };

      expect(queueNextPendingSavedResultPlay(G, G.pendingPlayCard)).toBe(true);
      expect(G.pendingPlayCard?.cardId).toBe('card-b');
      expect(G.pendingPlayCard?.resolutionDecision).not.toEqual(cardADecision);
      const before = structuredClone(G);

      const result =
        operation === 'choose'
          ? orchestration.choosePlacement(G, '0', 'frontLine', cardADecision)
          : orchestration.cancelPlay(G, '0', cardADecision);

      expect(result).toBe(INVALID_MOVE);
      expect(G).toEqual(before);
      expect(effectResolver.resolveCardPlacement).not.toHaveBeenCalled();
      expect(effectResolver.cancelPendingPlayCard).not.toHaveBeenCalled();
    }
  });

  it('submitDrawChoice lets the decision owner draw and resumes with the resolver owner', () => {
    const G = createTestGameState();
    G.playerTwoField.hand = [];
    G.playerTwoField.deck = [
      createTestCard({ gameCardId: 'opponent-bottom-card' }),
      createTestCard({ gameCardId: 'opponent-top-card' }),
    ];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: 'source-card',
      actionIndex: 0,
      ability: {
        id: 'ability-1',
        timing: 'onPlayed',
        actions: [{ type: 'draw', targetPlayer: 'opponent', count: 2, drawChoice: { min: 0 } }],
      } as CardAbility,
      drawChoice: {
        actionIndex: 0,
        resolverPlayerId: '0',
        sourceControllerId: '0',
        decisionOwnerId: '1',
        targetPlayerId: '1',
        min: 0,
        max: 2,
      },
      resolutionDecision: { decisionId: 'draw-decision', revision: 0 },
    };
    vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const result = orchestration.submitDrawChoice(G, '1', 2, {
      decisionId: 'draw-decision',
      revision: 0,
    });

    expect(G.playerTwoField.hand.map((card) => card.gameCardId)).toEqual([
      'opponent-bottom-card',
      'opponent-top-card',
    ]);
    expect(G.activeResolution.drawChoice).toBeUndefined();
    expect(G.activeResolution.lastActionResultCount).toBe(2);
    expect(G.activeResolution.actionIndex).toBe(1);
    expect(effectResolver.resolvePendingAbilityQueue).toHaveBeenCalledWith(G, '0', 2);
    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
  });

  it('rejects stale and missing draw callbacks without mutation', () => {
    const G = createTestGameState({ stage: 'resolveAbilities' });
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: 'source-card',
      actionIndex: 0,
      ability: {
        id: 'draw',
        timing: 'onPlayed',
        actions: [{ type: 'draw', targetPlayer: 'self', count: 1, drawChoice: { min: 1 } }],
      } as CardAbility,
      drawChoice: {
        actionIndex: 0,
        resolverPlayerId: '0',
        sourceControllerId: '0',
        decisionOwnerId: '0',
        targetPlayerId: '0',
        min: 1,
        max: 1,
      },
      resolutionDecision: { decisionId: 'draw-decision-b', revision: 0 },
    };
    const before = structuredClone(G);
    expect(
      orchestration.submitDrawChoice(G, '0', 1, { decisionId: 'draw-decision-a', revision: 0 }),
    ).toBe(INVALID_MOVE);
    expect(G).toEqual(before);
    G.activeResolution.resolutionDecision = undefined;
    const missingBefore = structuredClone(G);
    expect(orchestration.submitDrawChoice(G, '0', 1)).toBe(INVALID_MOVE);
    expect(G).toEqual(missingBefore);
  });

  it('submitDrawChoice rejects the resolver when the opponent owns the prompt', () => {
    const G = createTestGameState();
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: 'source-card',
      actionIndex: 0,
      ability: {
        id: 'ability-1',
        timing: 'onPlayed',
        actions: [{ type: 'draw', targetPlayer: 'opponent', count: 1, drawChoice: { min: 0 } }],
      } as CardAbility,
      drawChoice: {
        actionIndex: 0,
        resolverPlayerId: '0',
        sourceControllerId: '0',
        decisionOwnerId: '1',
        targetPlayerId: '1',
        min: 0,
        max: 1,
      },
    };

    const result = orchestration.submitDrawChoice(G, '0', 1);

    expect(result).toBe(INVALID_MOVE);
    expect(effectResolver.resolvePendingAbilityQueue).not.toHaveBeenCalled();
  });
});

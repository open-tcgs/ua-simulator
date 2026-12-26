import { describe, it, expect } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { resolveTargetIds } from './resolveTargetIds';
import { getValidTargetsForAction } from './getValidTargetsForAction';

describe('resolveTargetIds', () => {
  type TestAction = Parameters<typeof resolveTargetIds>[1];

  it('checks current field eligibility without replacing a committed result target', () => {
    const stayed = createTestCard({ gameCardId: 'stayed' });
    const departed = createTestCard({ gameCardId: 'departed' });
    const unrelated = createTestCard({ gameCardId: 'unrelated' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [stayed, unrelated], hand: [departed] }),
      activeResolution: {
        playerId: '0',
        completedActionResults: {
          played: {
            kind: 'play',
            entries: [
              { cardId: 'stayed', fromZone: 'deck', raid: false },
              { cardId: 'departed', fromZone: 'deck', raid: false },
            ],
          },
        },
      },
    });
    const action: TestAction = {
      type: 'switchState',
      target: 'savedResult',
      resultKey: 'played',
      state: 'active',
      playEvent: { fromZone: 'deck' },
      restrictions: { targetField: 'self', zones: ['frontLine', 'energyLine'] },
    };
    expect(resolveTargetIds(G, action, 'source-id', '0')).toEqual(['stayed']);
  });

  it('should resolve lastMovedCard to the ID in activeResolution', () => {
    const G = createTestGameState({
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        lastMovedCardId: 'target-card-id',
      },
    });
    const action: TestAction = {
      type: 'sideline',
      target: 'lastMovedCard',
    };

    const result = resolveTargetIds(G, action, 'source-id', '0');
    expect(result).toEqual(['target-card-id']);
  });

  it('should return empty if lastMovedCardId is missing', () => {
    const G = createTestGameState({
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        lastMovedCardId: undefined,
      },
    });
    const action: TestAction = {
      type: 'sideline',
      target: 'lastMovedCard',
    };

    const result = resolveTargetIds(G, action, 'source-id', '0');
    expect(result).toEqual([]);
  });

  it('should return empty if no activeResolution exists', () => {
    const G = createTestGameState({
      activeResolution: undefined,
    });
    const action: TestAction = {
      type: 'sideline',
      target: 'lastMovedCard',
    };

    const result = resolveTargetIds(G, action, 'source-id', '0');
    expect(result).toEqual([]);
  });

  it('should resolve lastChosen from target history when current prompt targets are empty', () => {
    const G = createTestGameState({
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        targets: [],
        targetHistory: [['chosen-card-id']],
      },
    });
    const action: TestAction = {
      type: 'modifyBP',
      target: 'lastChosen',
      amount: -500,
    };

    const result = resolveTargetIds(G, action, 'source-id', '0');
    expect(result).toEqual(['chosen-card-id']);
  });

  it('should prefer current targets over target history for lastChosen', () => {
    const G = createTestGameState({
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        targets: ['current-card-id'],
        targetHistory: [['previous-card-id']],
      },
    });
    const action: TestAction = {
      type: 'modifyBP',
      target: 'lastChosen',
      amount: -500,
    };

    const result = resolveTargetIds(G, action, 'source-id', '0');
    expect(result).toEqual(['current-card-id']);
  });

  it('should resolve savedResultRemainder by excluding consumed saved ids', () => {
    const G = createTestGameState({
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        savedActionResults: {
          chosen: ['first', 'second', 'third'],
        },
        consumedSavedActionResults: {
          chosen: ['second'],
        },
      },
    });
    const action: TestAction = {
      type: 'moveToZone',
      target: 'savedResultRemainder',
      resultKey: 'chosen',
      destinationZone: 'hand',
    };

    const result = resolveTargetIds(G, action, 'source-id', '0');
    expect(result).toEqual(['first', 'third']);
  });

  it('resolves only the exact causal source before stale chosen targets or last-moved history', () => {
    const causalSource = createTestCard({ gameCardId: 'causal-source', name: 'Causal Captain' });
    const wrongTarget = createTestCard({ gameCardId: 'wrong-target', name: 'Other Captain' });
    const lastMovedCard = createTestCard({ gameCardId: 'last-moved', name: 'SampleFI' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [causalSource, wrongTarget, lastMovedCard] }),
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        lastMovedCardId: lastMovedCard.gameCardId,
        context: { playerId: '0', causeCardId: wrongTarget.gameCardId },
      },
    });
    const action: TestAction = {
      type: 'gainKeyword',
      target: 'causalSource',
      keyword: 'doubleAttack',
      chosenTargets: [wrongTarget.gameCardId],
      restrictions: { zones: ['frontLine'] },
    };

    expect(
      resolveTargetIds(G, action, 'source-id', '0', {
        playerId: '0',
        causeCardId: causalSource.gameCardId,
      }),
    ).toEqual([causalSource.gameCardId]);
  });

  it('uses active resolution context only when no explicit trigger context is supplied', () => {
    const causalSource = createTestCard({ gameCardId: 'causal-source' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [causalSource] }),
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        context: { playerId: '0', causeCardId: causalSource.gameCardId },
      },
    });
    const action: TestAction = {
      type: 'gainKeyword',
      target: 'causalSource',
      keyword: 'doubleAttack',
    };

    expect(resolveTargetIds(G, action, 'source-id', '0')).toEqual([causalSource.gameCardId]);
  });

  it('returns no causal target when the cause is absent, missing, or leaves its allowed field zone', () => {
    const causalSource = createTestCard({ gameCardId: 'causal-source' });
    const G = createTestGameState({
      playerField: createTestField({ sidelined: [causalSource] }),
    });
    const action: TestAction = {
      type: 'gainKeyword',
      target: 'causalSource',
      keyword: 'doubleAttack',
      restrictions: { zones: ['frontLine', 'energyLine'] },
    };

    expect(resolveTargetIds(G, action, 'source-id', '0')).toEqual([]);
    expect(
      resolveTargetIds(G, action, 'source-id', '0', {
        playerId: '0',
        causeCardId: 'missing-card',
      }),
    ).toEqual([]);
    expect(
      resolveTargetIds(G, action, 'source-id', '0', {
        playerId: '0',
        causeCardId: causalSource.gameCardId,
      }),
    ).toEqual([]);
  });

  it('rejects a forged triggeringCard target instead of substituting the event card', () => {
    const triggering = createTestCard({ gameCardId: 'event-card', name: 'SampleDK' });
    const duplicate = createTestCard({ gameCardId: 'duplicate-name', name: 'SampleDK' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [triggering, duplicate] }),
    });
    const action: TestAction = {
      type: 'moveToZone',
      target: 'triggeringCard',
      destinationZone: 'sidelined',
      isInteractive: true,
      minSelection: 0,
      maxSelection: 1,
      chosenTargets: [duplicate.gameCardId],
      restrictions: { zones: ['frontLine'] },
    };

    expect(
      resolveTargetIds(G, action, 'source-id', '0', {
        playerId: '0',
        causeCardId: duplicate.gameCardId,
        triggeringCardId: triggering.gameCardId,
      }),
    ).toEqual([]);
  });

  it('applies source BP equality after converting an exact triggering-card target', () => {
    const source = createTestCard({ gameCardId: 'source', power: 4000 });
    const equal = createTestCard({ gameCardId: 'equal', power: 3500, tempBP: 500 });
    const lower = createTestCard({ gameCardId: 'lower', power: 3500 });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [source] }),
      playerTwoField: createTestField({ frontLine: [equal, lower] }),
    });
    const action: TestAction = {
      type: 'switchState',
      target: 'triggeringCard',
      state: 'resting',
      restrictions: {
        targetField: 'opponent',
        zones: ['frontLine'],
        matchesSourceCardProperties: ['currentBp'],
      },
    };

    expect(
      resolveTargetIds(G, action, 'source', '0', {
        playerId: '0',
        triggeringCardId: equal.gameCardId,
      }),
    ).toEqual([equal.gameCardId]);
    expect(
      resolveTargetIds(G, action, 'source', '0', {
        playerId: '0',
        triggeringCardId: lower.gameCardId,
      }),
    ).toEqual([]);
  });

  it('fails closed for missing or departed triggering cards', () => {
    const triggering = createTestCard({ gameCardId: 'event-card' });
    const G = createTestGameState({
      playerField: createTestField({ sidelined: [triggering] }),
    });
    const action: TestAction = {
      type: 'switchState',
      target: 'triggeringCard',
      state: 'active',
      restrictions: { zones: ['frontLine'] },
    };

    expect(
      resolveTargetIds(G, action, 'source-id', '0', {
        playerId: '0',
        triggeringCardId: triggering.gameCardId,
      }),
    ).toEqual([]);
    expect(
      resolveTargetIds(G, action, 'source-id', '0', {
        playerId: '0',
        triggeringCardId: 'missing-event-card',
      }),
    ).toEqual([]);
  });

  it('does not autofill an explicitly empty triggering-card selection', () => {
    const triggering = createTestCard({ gameCardId: 'event-card' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [triggering] }),
    });
    const context = { playerId: '0', triggeringCardId: triggering.gameCardId };
    const action: TestAction = {
      type: 'switchState',
      target: 'triggeringCard',
      state: 'active',
      isInteractive: true,
      restrictions: { minSelection: 0, maxSelection: 1 },
      chosenTargets: [],
    };

    expect(resolveTargetIds(G, action, 'source-id', '0', context)).toEqual([]);
    expect(
      resolveTargetIds(G, { ...action, chosenTargets: undefined }, 'source-id', '0', context),
    ).toEqual([triggering.gameCardId]);
  });

  it('resolves only the post-return direct Raid base, never another sideline card', () => {
    const directBase = createTestCard({ gameCardId: 'direct-base', requiredEnergy: 2 });
    const unrelated = createTestCard({ gameCardId: 'unrelated-base', requiredEnergy: 1 });
    const G = createTestGameState({
      playerField: createTestField({ sidelined: [directBase, unrelated] }),
    });
    const action: TestAction = {
      type: 'playCard',
      target: 'directReturnedRaidBase',
      restrictions: { zones: ['sidelined'], energyMax: 2 },
    };

    expect(
      resolveTargetIds(G, action, 'returned-top', '0', {
        playerId: '0',
        returnedTopId: 'returned-top',
        directBaseId: directBase.gameCardId,
        directBaseResultingZone: 'sidelined',
        wasRaidTopReturnReplacement: true,
      }),
    ).toEqual([directBase.gameCardId]);
    expect(
      getValidTargetsForAction(G, action, '0', 'returned-top', {
        playerId: '0',
        returnedTopId: 'returned-top',
        directBaseId: directBase.gameCardId,
        directBaseResultingZone: 'sidelined',
        wasRaidTopReturnReplacement: true,
      }),
    ).toEqual([directBase.gameCardId]);

    G.playerField.sidelined = [unrelated];
    G.playerField.removal = [directBase];
    expect(
      resolveTargetIds(G, action, 'returned-top', '0', {
        playerId: '0',
        directBaseId: directBase.gameCardId,
        directBaseResultingZone: 'sidelined',
        wasRaidTopReturnReplacement: true,
      }),
    ).toEqual([]);
    expect(
      getValidTargetsForAction(G, action, '0', 'returned-top', {
        playerId: '0',
        directBaseId: directBase.gameCardId,
        directBaseResultingZone: 'sidelined',
        wasRaidTopReturnReplacement: true,
      }),
    ).toEqual([]);
    expect(
      resolveTargetIds(G, action, 'returned-top', '0', {
        playerId: '0',
        directBaseId: unrelated.gameCardId,
        directBaseResultingZone: 'sidelined',
        wasRaidTopReturnReplacement: false,
      }),
    ).toEqual([]);
  });
});

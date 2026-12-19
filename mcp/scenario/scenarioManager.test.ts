import { afterEach, describe, expect, it } from 'vitest';
import { ScenarioManager } from './scenarioManager';
import { createTestCard } from './factories';
import { buildScenarioGame } from './scenarioGame';

describe('ScenarioManager', () => {
  const managers: ScenarioManager[] = [];

  function createManager(options?: ConstructorParameters<typeof ScenarioManager>[0]) {
    const manager = new ScenarioManager(options);
    managers.push(manager);
    return manager;
  }

  afterEach(() => {
    for (const manager of managers) {
      manager.closeAll();
    }
    managers.length = 0;
  });

  it('tracks isolated concurrent scenarios and cleans up on closeScenario', async () => {
    const manager = createManager();

    const s1 = await manager.startScenario({
      playerZero: {
        hand: [{ id: 'p0-h1', name: 'Unit A', power: 2000, apCost: 1, requiredEnergy: 0 }],
        apAvailable: 3,
      },
    });
    const s2 = await manager.startScenario({
      playerZero: {
        hand: [{ id: 'p0-h2', name: 'Unit B', power: 3000, apCost: 1, requiredEnergy: 0 }],
        apAvailable: 3,
      },
    });

    expect(manager.activeScenarioCount).toBe(2);
    expect(s1.scenarioId).not.toBe(s2.scenarioId);

    const stale = await manager.submitMove({
      scenarioId: s1.scenarioId,
      playerId: '0',
      move: 'playToFrontLine',
      args: ['0', 'p0-h1'],
      expectedStateId: s1.decision.stateId + 1,
    });
    expect(stale.accepted).toBe(false);
    expect(stale.error).toContain('Stale stateId');

    const playS1 = await manager.submitMove({
      scenarioId: s1.scenarioId,
      playerId: '0',
      move: 'playToFrontLine',
      args: ['0', 'p0-h1'],
      expectedStateId: s1.decision.stateId,
    });
    expect(playS1.accepted).toBe(true);
    expect(playS1.decision.boardSummary['0'].frontLine.map((c) => c.gameCardId)).toEqual(['p0-h1']);

    const s2Decision = await manager.getDecision(s2.scenarioId, 'developer');
    expect(s2Decision.boardSummary['0'].frontLine).toEqual([]);
    expect(s2Decision.boardSummary['0'].hand?.map((c) => c.gameCardId)).toEqual(['p0-h2']);

    const closeRes = await manager.closeScenario(s1.scenarioId);
    expect(closeRes.closed).toBe(true);
    // Both the rejected attempt and the accepted move appear in the trace.
    expect(closeRes.totalMovesRecorded).toBe(2);
    expect(manager.activeScenarioCount).toBe(1);
  });

  it('instantiates distinct cards from a validated override and its alias', () => {
    const { visibility: _visibility, ...candidate } = createTestCard({
      cardNumber: 'TEST/1',
      aliases: ['ALT/1'],
    });
    const { initialState } = buildScenarioGame('aliases', {
      candidateOverrides: { 'TEST/1': candidate },
      playerZero: { hand: ['TEST/1'] },
      playerOne: { hand: ['ALT/1'] },
    });
    const first = initialState.playerField.hand[0];
    const second = initialState.playerTwoField.hand[0];
    expect(second.name).toBe(first.name);
    expect(second.gameCardId).not.toBe(first.gameCardId);
  });

  it('rejects unprovided definitions and invalid overrides', () => {
    expect(() => buildScenarioGame('unknown', { playerZero: { hand: ['UNKNOWN'] } })).toThrow(
      'Unknown card',
    );
    expect(() => buildScenarioGame('invalid', { candidateOverrides: { X: {} } })).toThrow(
      'Invalid candidate override',
    );
  });
});

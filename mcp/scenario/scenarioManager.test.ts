import { resolveCardDefinition } from '../../src/game/selectors/cardDefinitionResolver';
import { MAX_MOVE_BYTES } from './contracts';
import * as decisions from '../decisions/getDecision';
import { vi, afterEach, describe, expect, it } from 'vitest';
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
    vi.restoreAllMocks();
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
    expect(resolveCardDefinition(second).name).toBe(resolveCardDefinition(first).name);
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
  it('dispatches seeded combat for the chosen seat and returns to main next turn', async () => {
    const manager = createManager();
    const start = await manager.startScenario({
      turnPlayer: '1',
      stage: 'combat',
      playerOne: { frontLine: [{ id: 'attacker' }] },
    });
    expect(start.decision.activePlayers).toEqual({ 0: 'idle', 1: 'combat' });
    const attack = await manager.submitMove({
      scenarioId: start.scenarioId,
      playerId: '1',
      move: 'startAttack',
      args: [0],
    });
    expect(attack.accepted).toBe(true);

    const initial = await manager.startScenario({ turn: 8, runInitialStartOfTurn: true });
    expect(initial.decision.turn).toBe(8);
    const end = await manager.startScenario({ stage: 'end', turn: 8 });
    const next = await manager.submitMove({
      scenarioId: end.scenarioId,
      playerId: '0',
      move: 'endTurn',
    });
    expect(next.accepted).toBe(true);
    expect(next.decision.turn).toBe(9);
    expect(next.decision.activePlayers).toEqual({ 0: 'idle', 1: 'main' });
    expect(next.decision.stage).toBe('main');
    await expect(
      manager.startScenario({ stage: 'combat', runInitialStartOfTurn: true }),
    ).rejects.toThrow(/main/);
    await expect(manager.startScenario(JSON.parse('{"stage":"block"}'))).rejects.toThrow();
  });

  it('advertises live energy-line grants, free draws and mandatory attacks', async () => {
    const manager = createManager();
    const { decision, scenarioId } = await manager.startScenario({
      playerZero: {
        apAvailable: 0,
        frontLine: [
          {
            id: 'source',
            overrides: {
              keywords: { mustAttackIfAble: { name: 'mustAttackIfAble', value: 1 } },
              abilities: [
                {
                  id: 'draw',
                  timing: 'duringYourTurn',
                  actions: [{ type: 'reduceExtraDrawCost', amount: 1 }],
                },
                {
                  id: 'grant',
                  timing: 'continuous',
                  actions: [
                    {
                      type: 'gainKeyword',
                      target: 'all',
                      keyword: 'attackFromEnergyLine',
                      count: 1,
                    },
                  ],
                },
              ],
            },
          },
        ],
        energyLine: [{ id: 'back' }],
      },
    });
    expect(decision.prompt.legalMoves).toContain('endMain');
    expect(decision.prompt.legalMoves).not.toContain('forceEndTurn');
    expect(decision.prompt.legalMoves).toContain('payApDraw');
    expect(decision.prompt).toMatchObject({
      details: {
        legalAttackers: expect.arrayContaining([expect.objectContaining({ cardId: 'back' })]),
      },
    });
    const draw = await manager.submitMove({ scenarioId, playerId: '0', move: 'payApDraw' });
    expect(draw.accepted).toBe(true);
    expect(draw.decision.prompt.legalMoves).not.toContain('payApDraw');
  });

  it('checks destination restrictions and removal permission for each card', async () => {
    const { decision } = await createManager().startScenario({
      playerZero: {
        frontLine: [
          {
            id: 'source',
            overrides: {
              abilities: [
                {
                  id: 'permit',
                  timing: 'continuous',
                  actions: [],
                  conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
                  playPermission: { originZone: 'removal', restrictions: { affinity: 'Test' } },
                },
              ],
            },
          },
        ],
        removal: [{ id: 'valid', affinities: 'Test' }, { id: 'invalid' }],
        hand: [
          {
            id: 'limited',
            overrides: {
              playRestrictions: [
                { zone: 'frontLine', conditions: [{ type: 'zoneCheck', value: 'energyLine' }] },
              ],
            },
          },
        ],
      },
    });
    expect(decision.prompt).toMatchObject({
      details: {
        legalPlays: [
          { cardId: 'limited', canFront: false, canEnergy: true },
          { cardId: 'valid', sourceZone: 'removal' },
        ],
      },
    });
  });

  it('counts UTF-8 bytes before dispatch or recording a rejection', async () => {
    const manager = createManager({ maxTraceEntries: 1 });
    const { scenarioId, decision } = await manager.startScenario();
    const move = { scenarioId, playerId: '0', move: 'payApDraw' } as const;
    const empty = { ...move, args: [''] };
    const padding = 'x'.repeat(MAX_MOVE_BYTES - Buffer.byteLength(JSON.stringify(empty)) - 1);
    await expect(manager.submitMove({ ...move, args: [padding + '\u00e9'] })).rejects.toThrow(
      /UTF-8 bytes/,
    );
    await expect(
      manager.submitMove({ ...move, move: 'x'.repeat(MAX_MOVE_BYTES), expectedStateId: 999 }),
    ).rejects.toThrow(/UTF-8 bytes/);
    expect((await manager.inspectTrace(scenarioId)).totalEntries).toBe(0);
    expect((await manager.getDecision(scenarioId)).stateId).toBe(decision.stateId);
    expect((await manager.submitMove({ ...move, args: [padding + 'x'] })).accepted).toBe(true);
  });

  it('limits rejected submissions before a later move can run', async () => {
    expect(() => createManager({ maxTraceEntries: 0 })).toThrow(/maxTraceEntries/);
    const manager = createManager({ maxTraceEntries: 1 });
    const { scenarioId } = await manager.startScenario();
    const move = { scenarioId, playerId: '0', move: 'payApDraw' } as const;
    expect((await manager.submitMove({ ...move, expectedStateId: 999 })).accepted).toBe(false);
    await expect(manager.submitMove(move)).rejects.toThrow(/trace limit/);
    expect((await manager.inspectTrace(scenarioId)).totalEntries).toBe(1);
  });

  it('reports an accepted move when the next prompt fails', async () => {
    const manager = createManager();
    const { scenarioId } = await manager.startScenario();
    vi.spyOn(decisions, 'getDecisionSnapshot').mockImplementationOnce(() => {
      throw new Error('private info');
    });
    await expect(
      manager.submitMove({ scenarioId, playerId: '0', move: 'payApDraw' }),
    ).rejects.toThrow(/Move accepted at stateId 1.*Do not retry/);
    expect((await manager.inspectTrace(scenarioId)).entries[0].observed.accepted).toBe(true);
  });

  it('rejects malformed runtime ability lists before drawing a card', async () => {
    await expect(
      createManager().startScenario({
        playerZero: { deck: [{ overrides: { tempAbilities: {} } }] },
      }),
    ).rejects.toThrow(/tempAbilities/);
  });

  it('rejects limits that would silently disable cleanup', () => {
    expect(() => createManager({ maxScenarios: NaN })).toThrow(/maxScenarios/);
    expect(() => createManager({ ttlMs: Infinity })).toThrow(/ttlMs/);
  });

  it('records admitted work before closing and rejects subsequent operations', async () => {
    const manager = createManager({ maxScenarios: 1 });
    for (let round = 0; round < 3; round++) {
      const { scenarioId } = await manager.startScenario();
      const move = manager.submitMove({ scenarioId, playerId: '0', move: 'payApDraw' });
      const trace = manager.inspectTrace(scenarioId);
      const close = manager.closeScenario(scenarioId);
      expect((await move).accepted).toBe(true);
      expect((await trace).totalEntries).toBe(1);
      expect(await close).toEqual({ scenarioId, closed: true, totalMovesRecorded: 1 });
      await expect(manager.inspectTrace(scenarioId)).rejects.toThrow(/closed/);
      await expect(
        manager.submitMove({ scenarioId, playerId: '0', move: 'endMain' }),
      ).rejects.toThrow(/closed/);
      expect(manager.activeScenarioCount).toBe(0);
    }
  });

  it('frees the slot when computing the first decision throws', async () => {
    const manager = createManager({ maxScenarios: 1 });
    vi.spyOn(decisions, 'getDecisionSnapshot').mockImplementationOnce(() => {
      throw new Error('initial decision failed');
    });
    await expect(manager.startScenario()).rejects.toThrow(/initial decision failed/);
    expect(manager.activeScenarioCount).toBe(0);
    await expect(manager.startScenario()).resolves.toHaveProperty('scenarioId');
  });

  it('rejects collisions with generated, nested, filler and opposite-seat IDs', () => {
    for (const id of ['p0-frontLine-0', 'hidden', 'nested', 'p0-life-filler-0']) {
      expect(() =>
        buildScenarioGame('duplicates', {
          playerZero: {
            frontLine: [
              {
                cardsUnder: [
                  { id: 'hidden', overrides: { cardsUnder: [{ gameCardId: 'nested' }] } },
                ],
              },
            ],
          },
          playerOne: { hand: [{ id }] },
        }),
      ).toThrow(/Duplicate scenario gameCardId/);
    }
  });

  it('applies explicit under-card rest values after instantiating numbered cards', () => {
    const { visibility: _visibility, ...candidate } = createTestCard({ restForDuration: 1 });
    const { initialState } = buildScenarioGame('rest', {
      candidateOverrides: { X: candidate },
      playerZero: {
        frontLine: [
          {
            cardsUnder: [
              { cardNumber: 'X', restForDuration: 0 },
              { cardNumber: 'X', restForDuration: 2 },
              { cardNumber: 'X' },
            ],
          },
        ],
      },
    });
    expect(initialState.playerField.frontLine[0].cardsUnder?.map((c) => c.restForDuration)).toEqual(
      [0, 2, 1],
    );
  });
});

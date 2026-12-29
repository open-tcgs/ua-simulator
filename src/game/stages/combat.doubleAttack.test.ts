import { describe, it, expect } from 'vitest';
import { createTestCard } from '../test';
import { createTestGameState, setupClient, waitForSync } from '../test';
import type { Card } from '../../types/card/publicTypes';

describe('Double Attack Keyword', () => {
  it('should reset restForDuration after the first attack (direct)', async () => {
    const G = createTestGameState();
    const attacker: Card = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'attacker1',
      restForDuration: 0,
      power: 3000,
      damage: 1,
      keywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
    };
    G.playerField.frontLine = [attacker];
    G.playerField.life = [createTestCard({ color: 'yellow' })];
    G.playerTwoField.frontLine = [];
    G.playerTwoField.life = [createTestCard({ color: 'blue' }), createTestCard({ color: 'blue' })];
    G.playerId = '0';
    G.playerTwoId = '1';
    G.setupComplete = true;
    G.stage = 'combat';

    const { p0 } = await setupClient(G);
    await waitForSync();

    // 1. Start Attack
    p0.moves.startAttack(0);
    await waitForSync();

    let state = p0.store.getState().G;
    expect(state.combatState?.phase).toBe('LIFE_TARGETING');
    expect(state.turnHistory.attackCount['attacker1']).toBe(1);
    expect(state.turnHistory.attackCountByPlayer?.['0']).toBe(1);
    expect(state.playerField.frontLine[0].restForDuration).toBe(1);

    // 2. Direct attack resolves automatically with no blocker
    p0.moves.targetLife(0);
    await waitForSync();

    state = p0.store.getState().G;
    // Verify damage dealt
    expect(state.playerTwoField.life.length).toBe(1);
    // Verify Double Attack reset restForDuration
    expect(state.playerField.frontLine[0].restForDuration).toBe(0);
  });

  it('should NOT reset restForDuration after the second attack', async () => {
    const G = createTestGameState();
    const attacker: Card = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'attacker1',
      restForDuration: 0,
      keywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
    };
    G.playerField.frontLine = [attacker];
    G.playerField.life = [createTestCard({ color: 'yellow' })];
    G.playerTwoField.frontLine = [];
    G.playerTwoField.life = [createTestCard({ color: 'blue' })];
    G.turnHistory.attackCount['attacker1'] = 1; // Simulate already attacked once
    G.turnHistory.attackCountByPlayer = { '0': 1 }; // Simulate player already attacked once
    G.playerId = '0';
    G.playerTwoId = '1';
    G.setupComplete = true;
    G.stage = 'combat';

    const { p0 } = await setupClient(G);
    await waitForSync();

    // 1. Start Second Attack
    p0.moves.startAttack(0);
    await waitForSync();

    const state = p0.store.getState().G;
    expect(state.turnHistory.attackCount['attacker1']).toBe(2);
    expect(state.turnHistory.attackCountByPlayer?.['0']).toBe(2);
    // Verify damage was dealt
    expect(state.playerTwoField.life.length).toBe(0);
    // Verify restForDuration remains 1 (rested)
    expect(state.playerField.frontLine[0].restForDuration).toBe(1);
  });

  it('should reset restForDuration after a blocked attack where attacker survives', async () => {
    const G = createTestGameState();
    const attacker: Card = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'attacker1',
      restForDuration: 0,
      power: 5000,
      keywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
    };
    const blocker: Card = {
      ...createTestCard({ color: 'blue' }),
      gameCardId: 'blocker1',
      power: 2000,
      restForDuration: 0,
    };

    G.playerField.frontLine = [attacker];
    G.playerField.life = [createTestCard({ color: 'yellow' })];
    G.playerTwoField.frontLine = [blocker];
    G.playerTwoField.life = [createTestCard({ color: 'blue' })];
    G.playerId = '0';
    G.playerTwoId = '1';
    G.setupComplete = true;
    G.stage = 'combat';

    const { p0, p1 } = await setupClient(G);
    await waitForSync();

    // 1. Start Attack
    p0.moves.startAttack(0);
    await waitForSync();

    // 2. Declare Block
    expect(p1.store.getState().ctx.activePlayers?.['1']).toBe('block');
    p1.moves.declareBlock(0);
    await waitForSync();

    const state = p0.store.getState().G;
    // Attacker Power 5000 >= Blocker 2000 -> Blocker sidelined.
    expect(state.playerTwoField.sidelined.length).toBe(1);
    // Attacker should handle doubleAttack reset.
    expect(state.playerField.frontLine[0].restForDuration).toBe(0);
    expect(state.turnHistory.attackCount['attacker1']).toBe(1);
  });

  it('should reset restForDuration after skipBlock (explicit skip)', async () => {
    const G = createTestGameState();
    const attacker: Card = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'attacker1',
      restForDuration: 0,
      power: 5000,
      keywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
    };
    G.playerField.frontLine = [attacker];
    G.playerField.life = [createTestCard({ color: 'blue' })];
    G.playerTwoField.frontLine = [createTestCard({ color: 'yellow', restForDuration: 0 })];
    G.playerTwoField.life = [createTestCard({ color: 'blue' })];
    G.playerId = '0';
    G.playerTwoId = '1';
    G.setupComplete = true;
    G.stage = 'combat';

    const { p0, p1 } = await setupClient(G);
    await waitForSync();

    p0.moves.startAttack(0);
    await waitForSync();
    const before = p1.store.getState();
    expect(before.ctx.activePlayers?.['1']).toBe('block');
    expect(before.G.playerField.frontLine[0].restForDuration).toBeGreaterThan(0);
    p1.moves.skipBlock();
    await waitForSync();

    const after = p0.store.getState();
    expect(after._stateID).toBeGreaterThan(before._stateID);
    expect(after.ctx.activePlayers?.['1']).not.toBe('block');
    const state = after.G;
    expect(state.playerField.frontLine[0].restForDuration).toBe(0);
  });

  it('should reset restForDuration even if attacker is blocked and DOES NOT kill the blocker', async () => {
    const G = createTestGameState();
    const attacker: Card = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'attacker1',
      restForDuration: 0,
      power: 1000,
      keywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
    };
    const blocker: Card = {
      ...createTestCard({ color: 'blue' }),
      gameCardId: 'blocker1',
      power: 2000,
      restForDuration: 0,
      keywords: { doubleBlock: { name: 'doubleBlock', value: 1 } },
    };

    G.playerField.frontLine = [attacker];
    G.playerField.life = [createTestCard({ color: 'yellow' })];
    G.playerTwoField.frontLine = [blocker];
    G.playerTwoField.life = [createTestCard({ color: 'blue' })];
    G.playerId = '0';
    G.playerTwoId = '1';
    G.setupComplete = true;
    G.stage = 'combat';

    const { p0, p1 } = await setupClient(G);
    await waitForSync();

    // 1. Attack
    p0.moves.startAttack(0);
    await waitForSync();

    // 2. Block
    const before = p1.store.getState();
    expect(before.ctx.activePlayers?.['1']).toBe('block');
    expect(before.G.playerField.frontLine[0].restForDuration).toBe(1);
    p1.moves.declareBlock(0);
    await waitForSync();

    const state = p0.store.getState().G;
    expect(p0.store.getState()._stateID).toBeGreaterThan(before._stateID);
    expect(p0.store.getState().ctx.activePlayers?.['1']).not.toBe('block');
    // Blocker survives (2000 > 1000) -> Not sidelined
    expect(state.playerTwoField.frontLine.length).toBe(1);
    // Blocker should restand (Double Block)
    expect(state.playerTwoField.frontLine[0].restForDuration).toBe(0);
    // Attacker SHOULD restand (Double Attack)
    expect(state.playerField.frontLine[0].restForDuration).toBe(0);
  });
});

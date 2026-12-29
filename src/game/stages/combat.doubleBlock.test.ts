import { describe, it, expect } from 'vitest';
import { setupClient, waitForSync } from '../test/test-utils';
import { createTestCard } from '../test';
import { createTestGameState } from '../test';

describe('Keyword: Double Block', () => {
  it('Should reset restForDuration if blocker wins and has doubleBlock', async () => {
    const G = createTestGameState();

    // Attacker: Power 3000
    const attacker = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'attacker',
      power: 3000,
      restForDuration: 0,
      damage: 0,
    };
    // Defender: Power 4000 (Wins), with doubleBlock
    const blocker = {
      ...createTestCard({ color: 'blue' }),
      gameCardId: 'blocker',
      power: 4000,
      restForDuration: 0,
      damage: 0,
      keywords: { doubleBlock: { value: 1, name: 'doubleBlock' as const } },
    };

    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.playerField.life = [createTestCard({ color: 'yellow' })];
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

    // Verify results
    const state = p0.store.getState().G;
    expect(state.turnHistory.blockCount.blocker).toBe(1);
    expect(state.playerTwoField.frontLine[0].gameCardId).toBe('blocker');
    expect(state.playerTwoField.frontLine[0].restForDuration).toBe(0);
  });

  it('Should set restForDuration = 1 after the second block for doubleBlock unit', async () => {
    const G = createTestGameState();

    // Attacker 1 & 2
    const attacker1 = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'attacker1',
      power: 3000,
      restForDuration: 0,
      damage: 0,
    };
    const attacker2 = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'attacker2',
      power: 3000,
      restForDuration: 0,
      damage: 0,
    };

    // Defender with doubleBlock (Wins against both)
    const blocker = {
      ...createTestCard({ color: 'blue' }),
      gameCardId: 'blocker',
      power: 4000,
      restForDuration: 0,
      damage: 0,
      keywords: { doubleBlock: { value: 1, name: 'doubleBlock' as const } },
    };

    G.playerField.frontLine = [attacker1, attacker2];
    G.playerTwoField.frontLine = [blocker];
    G.playerField.life = [createTestCard({ color: 'yellow' })];
    G.playerTwoField.life = [createTestCard({ color: 'blue' }), createTestCard({ color: 'blue' })];
    G.playerId = '0';
    G.playerTwoId = '1';
    G.setupComplete = true;
    G.stage = 'combat';

    const { p0, p1 } = await setupClient(G);
    await waitForSync();

    // --- Attack 1 ---
    p0.moves.startAttack(0);
    await waitForSync();
    p1.moves.declareBlock(0);
    await waitForSync();

    // Should be unrested
    let state = p0.store.getState().G;
    expect(state.playerTwoField.frontLine[0].restForDuration).toBe(0);

    // --- Attack 2 ---
    p0.moves.startAttack(1); // Second attacker
    await waitForSync();
    p1.moves.declareBlock(0);
    await waitForSync();

    // Should be rested now (used double block)
    state = p0.store.getState().G;
    expect(state.playerTwoField.frontLine[0].restForDuration).toBe(1);
  });

  it('Should NOT reset restForDuration if blocker wins but NO doubleBlock', async () => {
    const G = createTestGameState();

    const attacker = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'attacker',
      power: 3000,
      restForDuration: 0,
      damage: 0,
    };
    const blocker = {
      ...createTestCard({ color: 'blue' }),
      gameCardId: 'blocker',
      power: 4000,
      restForDuration: 0,
      damage: 0,
    }; // No doubleBlock

    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.playerField.life = [createTestCard({ color: 'yellow' })];
    G.playerTwoField.life = [createTestCard({ color: 'blue' })];
    G.playerId = '0';
    G.playerTwoId = '1';
    G.setupComplete = true;
    G.stage = 'combat';

    const { p0, p1 } = await setupClient(G);
    await waitForSync();

    p0.moves.startAttack(0);
    await waitForSync();
    p1.moves.declareBlock(0);
    await waitForSync();

    const state = p0.store.getState().G;
    expect(state.playerTwoField.frontLine[0].restForDuration).toBe(1);
  });
});

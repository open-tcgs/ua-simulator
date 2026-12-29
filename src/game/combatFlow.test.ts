import { describe, it, expect } from 'vitest';
import { setupClient, waitForSync } from './test/test-utils';
import type { Card } from '../types/card/publicTypes';
import { createTestCard } from './test';
import { createTestGameState } from './test';

it('preserves a pending life attack when another attacker is declared early', async () => {
  const G = createTestGameState({
    stage: 'main',
    setupComplete: true,
    playerId: '0',
    playerTwoId: '1',
  });
  G.playerField.frontLine = ['first', 'second'].map((gameCardId) =>
    createTestCard({ gameCardId, restForDuration: 0 }),
  );
  G.playerField.life = [createTestCard({ gameCardId: 'own-life' })];
  G.playerTwoField.frontLine = [];
  G.playerTwoField.life = ['life-a', 'life-b', 'life-c'].map((gameCardId) =>
    createTestCard({ gameCardId }),
  );
  const { p0, p1 } = await setupClient(G);
  const state = () => {
    const synced = p1.getState();
    if (!synced) throw new Error('Defender has no synchronized game state');
    return synced.G;
  };

  p0.moves.attack(0, '0', 'frontLine');
  await waitForSync();
  expect(state().combatState).toMatchObject({ phase: 'LIFE_TARGETING', attackerCardId: 'first' });

  p0.moves.startAttack(1, '0', 'frontLine');
  await waitForSync();
  expect(state().combatState).toMatchObject({ phase: 'LIFE_TARGETING', attackerCardId: 'first' });
  expect(state().playerField.frontLine.map((card) => card.restForDuration)).toEqual([1, 0]);

  p0.moves.targetLife(0);
  await waitForSync();
  expect(state().playerTwoField.life).toHaveLength(2);

  p0.moves.startAttack(1, '0', 'frontLine');
  await waitForSync();
  expect(state().combatState.attackerCardId).toBe('second');
  p0.moves.targetLife(0);
  await waitForSync();
  expect(state().playerTwoField.life).toHaveLength(1);
});

describe('Bug Reproduction: Player 1 Blocking', () => {
  it('Player 1 should be in block stage when Player 2 targets life', async () => {
    // Create a valid blocker card for P0 (ID '0')
    const blockerCard: Card = {
      ...createTestCard({ color: 'purple' }),
      gameCardId: 'p0-blocker-1',
      name: 'Blocker Unit',
      power: 1000,
      restForDuration: 0,
    };

    // Create a valid attacker for P1 (ID '1')
    const attackerCard: Card = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'p1-attacker-1',
      power: 2000,
      restForDuration: 0,
    };

    // Initial state setup
    const initialState = createTestGameState({
      playerField: {
        frontLine: [blockerCard],
        hand: [],
        deck: [],
        life: [createTestCard({ color: 'purple' }), createTestCard({ color: 'purple' })],
        energyLine: [],
        apLine: [],
        sidelined: [],
        removal: [],
        energyAvailable: 0,
        apAvailable: 0,
      },
      playerTwoField: {
        frontLine: [attackerCard],
        hand: [],
        deck: [createTestCard({ gameCardId: 'p1-deck-0' })],
        life: [createTestCard({ color: 'yellow' })],
        energyLine: [],
        apLine: [],
        sidelined: [],
        removal: [],
        energyAvailable: 0,
        apAvailable: 0,
      },
      playerId: '0',
      playerTwoId: '1',
      setupComplete: true,
      stage: 'main',
    });

    const { p0, p1 } = await setupClient(initialState);

    // Player 1 (p1) is the current player
    // Move to combat phase
    p0.moves.endMain();
    p0.moves.endCombat();
    p0.moves.endTurn();

    // P1 Combat: Start Attack with attacker at index 0
    p1.moves.attack(0);
    // P1 targets life (index 0)
    p1.moves.targetLife(0);

    const state = p0.store.getState();
    const activePlayers = state.ctx.activePlayers;

    // Player 0 (p0) should be in 'block' stage
    expect(activePlayers?.['0']).toBe('block');
    expect(activePlayers?.['0']).not.toBe('combat');
  }, 30000);

  it('should not enter block stage when the defender has no valid blockers', async () => {
    const attackerCard: Card = {
      ...createTestCard({ color: 'yellow' }),
      gameCardId: 'p1-attacker-1',
      power: 2000,
      restForDuration: 0,
    };

    const initialState = createTestGameState({
      playerField: {
        frontLine: [],
        hand: [],
        deck: [],
        life: [createTestCard({ color: 'purple' }), createTestCard({ color: 'purple' })],
        energyLine: [],
        apLine: [],
        sidelined: [],
        removal: [],
        energyAvailable: 0,
        apAvailable: 0,
      },
      playerTwoField: {
        frontLine: [attackerCard],
        hand: [],
        deck: [createTestCard({ gameCardId: 'p1-deck-0' })],
        life: [createTestCard({ color: 'yellow' })],
        energyLine: [],
        apLine: [],
        sidelined: [],
        removal: [],
        energyAvailable: 0,
        apAvailable: 0,
      },
      playerId: '0',
      playerTwoId: '1',
      setupComplete: true,
      stage: 'main',
    });

    const { p0, p1 } = await setupClient(initialState);

    p0.moves.endMain();
    p0.moves.endCombat();
    p0.moves.endTurn();

    p1.moves.attack(0);
    expect(p1.store.getState().G.combatState.phase).toBe('LIFE_TARGETING');
    p1.moves.targetLife(0);
    expect(p0.store.getState().G.playerField.life).toHaveLength(1);

    const state = p0.store.getState();
    const activePlayers = state.ctx.activePlayers;

    expect(activePlayers?.['0']).not.toBe('block');
    expect(state.G.combatState.phase).not.toBe('BLOCK_DECLARATION');
  }, 30000);
});

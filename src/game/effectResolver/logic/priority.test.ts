import { Card, GameState } from '@core-types';
import { describe, it, expect, vi } from 'vitest';
import { triggerAbilities } from './triggerAbility';
import { commitTriggers } from './commitTriggers';
import { createTestCard, createTestGameState } from '../../test/factories';

// Mock queueAbilityInstance to track order
vi.mock('../mutators/queueAbilityInstance', () => ({
  queueAbilityInstance: vi.fn((G, instance) => {
    G.pendingAbilities.push(instance);
  }),
}));

describe('Multi-player Trigger Priority', () => {
  const createMockCard = (id: string): Card =>
    createTestCard({
      gameCardId: id,
      name: 'Test Card',
      power: 500,
      color: 'red',
      abilities: [
        {
          id: 'trigger-1',
          timing: 'onTurnStart',
          actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
        },
      ],
      restForDuration: 0,
      raidTargets: [],
    });

  const createInitialState = (): GameState =>
    createTestGameState({
      playerId: '0',
      playerTwoId: '1',
      playerField: {
        frontLine: [createMockCard('card-0')],
        energyLine: [],
        hand: [],
        deck: [],
        removal: [],
        sidelined: [],
        apLine: [],
        apAvailable: 0,
        energyAvailable: 0,
        life: [],
      },
      playerTwoField: {
        frontLine: [createMockCard('card-1')],
        energyLine: [],
        hand: [],
        deck: [],
        removal: [],
        sidelined: [],
        apLine: [],
        apAvailable: 0,
        energyAvailable: 0,
        life: [],
      },
      pendingAbilities: [],
      triggerBuffer: [],
      turn: 1,
      stage: 'main',
    });

  it('should prioritize Player 0 triggers when Player 0 is the active player', () => {
    const G = createInitialState();
    const context = { playerId: '0' };

    // Trigger with buffering
    triggerAbilities(G, 'onTurnStart', context, undefined, [], true);

    expect(G.triggerBuffer).toHaveLength(2);

    // Commit triggers
    commitTriggers(G, '0');

    expect(G.pendingAbilities).toHaveLength(2);
    expect(G.pendingAbilities[0].playerId).toBe('0');
    expect(G.pendingAbilities[1].playerId).toBe('1');
  });

  it('should prioritize Player 1 triggers when Player 1 is the active player', () => {
    const G = createInitialState();
    const context = { playerId: '1' };

    // Trigger with buffering
    triggerAbilities(G, 'onTurnStart', context, undefined, [], true);

    expect(G.triggerBuffer).toHaveLength(2);

    // Commit triggers (Player 1 is active)
    commitTriggers(G, '1');

    expect(G.pendingAbilities).toHaveLength(2);
    expect(G.pendingAbilities[0].playerId).toBe('1');
    expect(G.pendingAbilities[1].playerId).toBe('0');
  });

  it('should eliminate loop order bias even without buffering', () => {
    const G = createInitialState();

    // When Player 1 is active, triggerAbilities loop should prioritize Player 1
    // even if queueing immediately (due to the fixed loop order fix)
    triggerAbilities(G, 'onTurnStart', { playerId: '1' }, undefined, [], false);

    expect(G.pendingAbilities).toHaveLength(2);
    expect(G.pendingAbilities[0].playerId).toBe('1');
    expect(G.pendingAbilities[1].playerId).toBe('0');
  });
});

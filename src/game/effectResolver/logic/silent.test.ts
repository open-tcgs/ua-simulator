import { Card, GameState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { resolvePendingAbilityQueue } from './pendingAbility';
import { triggerAbilities } from './triggerAbility';
import { resolveCombatTriggers } from './combat';
import { createTestCard, createTestGameState } from '../../test/factories';

describe('Silent Ability Resolution', () => {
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
        deck: [createTestCard({ gameCardId: 'card-d' })], // Need a card to draw
        removal: [],
        sidelined: [],
        apLine: [],
        apAvailable: 0,
        energyAvailable: 0,
        life: [],
      },
      turn: 1,
      stage: 'main',
    });

  it('should resolve a single passive trigger silently', () => {
    const G = createInitialState();

    // Trigger immediately (no buffer)
    triggerAbilities(G, 'onTurnStart', { playerId: '0' }, undefined, [], false);

    expect(G.pendingAbilities).toHaveLength(1);

    const result = resolvePendingAbilityQueue(G, '0');

    expect(result.status).toBe('COMPLETE');
    expect(G.pendingAbilities).toHaveLength(0);
    expect(G.playerField.hand).toHaveLength(1); // Action executed
  });

  it('should resolve multiple passive triggers silently', () => {
    const G = createInitialState();
    // Add another passive card
    G.playerField.frontLine.push(createMockCard('card-1'));
    G.playerField.deck.push(createTestCard({ gameCardId: 'card-d2' }));

    triggerAbilities(G, 'onTurnStart', { playerId: '0' }, undefined, [], false);

    expect(G.pendingAbilities).toHaveLength(2);

    const result = resolvePendingAbilityQueue(G, '0');

    expect(result.status).toBe('COMPLETE');
    expect(G.pendingAbilities).toHaveLength(0);
    expect(G.playerField.hand).toHaveLength(2); // Both executed
  });

  it('should NOT require manual ordering for multiple passive triggers', () => {
    const G = createInitialState();
    G.playerField.frontLine.push(createMockCard('card-1'));
    G.playerField.deck.push(createTestCard({ gameCardId: 'card-d2' }));

    // Trigger with buffering
    triggerAbilities(G, 'onTurnStart', { playerId: '0' }, undefined, [], true);

    expect(G.triggerBuffer).toHaveLength(2);

    // resolveCombatTriggers should commit them silently
    const result = resolveCombatTriggers(G, '0');

    expect(result.status).toBe('COMPLETE');
    expect(G.pendingAbilities).toHaveLength(0);
    expect(G.triggerBuffer).toHaveLength(0);
    expect(G.playerField.hand).toHaveLength(2);
  });

  it('should REQUIRE manual ordering if one of the triggers is active', () => {
    const G = createInitialState();
    const activeCard = createMockCard('card-active');
    activeCard.abilities[0].optional = true;
    G.playerField.frontLine = [createMockCard('card-passive'), activeCard];

    triggerAbilities(G, 'onTurnStart', { playerId: '0' }, undefined, [], true);
    expect(G.triggerBuffer).toHaveLength(2);

    const result = resolveCombatTriggers(G, '0');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    expect(result.stage).toBe('orderTriggers');
  });
});

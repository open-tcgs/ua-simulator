import { describe, test, expect, beforeEach } from 'vitest';
import { GameState, Card } from '../types';
import { createTestGameState } from './test/factories';
import { triggerAbilities, updateEnergyAvailable } from './effectResolver';

describe('Energy Generation Logic', () => {
  let G: GameState;
  const playerId = '0';

  beforeEach(() => {
    G = createTestGameState({ turnPlayerId: '0' });
    G.playerField.energyLine = [];
  });

  const createMockCard = (id: string, name: string, energyGen: number): Card => ({
    gameCardId: id,
    name,
    power: 1000,
    requiredEnergy: 0,
    apCost: 1,
    affinities: '',
    rarity: 'C',
    color: 'purple',
    damage: 1,
    energyGeneration: energyGen,
    tempEnergyGeneration: 0,
    restForDuration: 0,
    type: 'character',
    canMoveToFrontLine: true,
    abilities: [],
    tempKeywords: {},
    keywords: {},
    tempBP: 0,
    isRaided: false,
    raidTargets: [],
    raidedCard: id === 'raid' ? 'base' : undefined,
    cardNumber: `TEST-${id}`,
    tempAbilities: [],
  });

  test('should calculate base energy generation correctly', () => {
    const card = createMockCard('c1', 'Base Card', 1);
    G.playerField.energyLine = [card];

    updateEnergyAvailable(G, G.playerField, playerId);
    expect(G.playerField.energyAvailable).toBe(1);
  });

  test('should calculate active energy generation correctly (met condition)', () => {
    const card = createMockCard('c1', 'Active Energy Card', 1);
    card.abilities = [
      {
        id: 'active-energy',
        timing: 'duringYourTurn',
        description: 'If active, +1 energy',
        conditions: [
          {
            type: 'restCheck',
            operator: '==',
            value: 0,
          },
        ],
        actions: [{ type: 'gainEnergyGeneration', amount: 1 }],
      },
    ];

    G.playerField.energyLine = [card];

    // Card is active (restForDuration = 0)
    updateEnergyAvailable(G, G.playerField, playerId);
    expect(G.playerField.energyAvailable).toBe(2);
  });

  test('should calculate active energy generation correctly (unmet condition)', () => {
    const card = createMockCard('c1', 'Active Energy Card', 1);
    card.abilities = [
      {
        id: 'active-energy',
        timing: 'duringYourTurn',
        description: 'If active, +1 energy',
        conditions: [
          {
            type: 'restCheck',
            operator: '==',
            value: 0,
          },
        ],
        actions: [{ type: 'gainEnergyGeneration', amount: 1 }],
      },
    ];

    // Card is rested (restForDuration = 1)
    card.restForDuration = 1;
    G.playerField.energyLine = [card];

    updateEnergyAvailable(G, G.playerField, playerId);
    expect(G.playerField.energyAvailable).toBe(1);
  });

  test('should toggle energy generation when card state changes', () => {
    const card = createMockCard('c1', 'Active Energy Card', 1);
    card.abilities = [
      {
        id: 'active-energy',
        timing: 'duringYourTurn',
        description: 'If active, +1 energy',
        conditions: [
          {
            type: 'restCheck',
            operator: '==',
            value: 0,
          },
        ],
        actions: [{ type: 'gainEnergyGeneration', amount: 1 }],
      },
    ];

    G.playerField.energyLine = [card];

    // 1. Initially active
    updateEnergyAvailable(G, G.playerField, playerId);
    expect(G.playerField.energyAvailable).toBe(2);

    // 2. Rest the card
    card.restForDuration = 1;
    updateEnergyAvailable(G, G.playerField, playerId);
    expect(G.playerField.energyAvailable).toBe(1);

    // 3. Re-activate the card
    card.restForDuration = 0;
    updateEnergyAvailable(G, G.playerField, playerId);
    expect(G.playerField.energyAvailable).toBe(2);
  });

  test('should not apply duringYourTurn energy generation on the opponent turn', () => {
    const card = createMockCard('c1', 'Active Energy Card', 1);
    card.abilities = [
      {
        id: 'active-energy',
        timing: 'duringYourTurn',
        description: 'If active, +1 energy',
        conditions: [
          {
            type: 'restCheck',
            operator: '==',
            value: 0,
          },
        ],
        actions: [{ type: 'gainEnergyGeneration', amount: 1 }],
      },
    ];

    G.playerField.energyLine = [card];
    G.turnPlayerId = '1';

    updateEnergyAvailable(G, G.playerField, playerId);
    expect(G.playerField.energyAvailable).toBe(1);
  });

  test('should sideline character at end of main phase', () => {
    const card = createMockCard('c1', 'End Main Card', 1);
    card.abilities = [
      {
        id: 'end-main-sideline',
        timing: 'onMainPhaseEnd',
        description: 'At end of main, sideline this character',
        actions: [{ type: 'sideline', target: 'self' }],
      },
    ];

    G.playerField.frontLine = [card];
    G.playerField.energyLine = [];

    // Simulate end of main phase trigger
    triggerAbilities(G, 'onMainPhaseEnd', { playerId });

    expect(G.playerField.frontLine).toHaveLength(0);
    expect(G.playerField.sidelined).toHaveLength(1);
    expect(G.playerField.sidelined[0].gameCardId).toBe('c1');
  });

  test('should bypass sideline effect if character is raided', () => {
    const baseCard = createMockCard('base', 'Base Card', 1);
    baseCard.abilities = [
      {
        id: 'end-main-sideline',
        timing: 'onMainPhaseEnd',
        description: 'At end of main, sideline this character',
        actions: [{ type: 'sideline', target: 'self' }],
      },
    ];

    const raidCard = createMockCard('raid', 'Raid Card', 1);
    raidCard.isRaided = true;
    raidCard.raidedCard = baseCard.gameCardId;

    G.playerField.frontLine = [raidCard];
    G.playerField.energyLine = [];

    // Simulate end of main phase trigger
    triggerAbilities(G, 'onMainPhaseEnd', { playerId });

    // The raid card should NOT be sidelined because the base card's ability
    // is inside the raid stack and should not be seen by triggerAbilities(G, 'onMainPhaseEnd', ...)
    expect(G.playerField.frontLine).toHaveLength(1);
    expect(G.playerField.frontLine[0].gameCardId).toBe('raid');
    expect(G.playerField.sidelined).toHaveLength(0);
  });
});

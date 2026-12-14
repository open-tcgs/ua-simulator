import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import { describe, it, expect } from 'vitest';
import { executeActions } from './execute';
import { createTestCard, createTestGameState } from '../test/factories';
import { EffectAction, GameState, ActionZones } from '@core-types';

describe('Dynamic Value Integration', () => {
  const setupGameWithMovedCard = (fromZone: ActionZones) => {
    const G = createTestGameState();

    // Clear all fields to avoid trigger spam from default decks
    G.playerField.hand = [];
    G.playerField.frontLine = [];
    G.playerField.energyLine = [];
    G.playerField.sidelined = [];
    G.playerField.deck = [];
    G.playerField.removal = [];

    G.playerTwoField.hand = [];
    G.playerTwoField.frontLine = [];
    G.playerTwoField.energyLine = [];
    G.playerTwoField.sidelined = [];
    G.playerTwoField.deck = [];
    G.playerTwoField.removal = [];

    const movedCard = createTestCard({
      gameCardId: 'moved-card',
      requiredEnergy: 4,
      power: 4000,
      apCost: 2,
    });
    const targetCard = createTestCard({ gameCardId: 'target-card', power: 3000 });

    // Setup initial position
    if (fromZone === 'hand') G.playerField.hand.push(movedCard);
    else if (fromZone === 'frontLine') G.playerField.frontLine.push(movedCard);
    else if (fromZone === 'energyLine') G.playerField.energyLine.push(movedCard);
    else if (fromZone === 'sidelined') G.playerField.sidelined.push(movedCard);
    else if (fromZone === 'deck') G.playerField.deck.push(movedCard);

    G.playerField.frontLine.push(targetCard);

    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source-id',
    };

    return { G, movedCard, targetCard };
  };

  const runDynamicBPChange = (
    G: GameState,
    toZone: ActionZones,
    attribute: 'requiredEnergy' | 'power' | 'apCost',
    multiplier: number,
  ) => {
    const actions: EffectAction[] = [
      {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: toZone,
        chosenTargets: ['moved-card'],
      },
      {
        type: 'modifyBP',
        chosenTargets: ['target-card'],
        dynamicValue: {
          source: 'lastMovedCard',
          attribute,
          multiplier,
        },
      },
    ];
    executeActions(G, actions, 'source-id', '0');
  };

  const transitions: { from: ActionZones; to: ActionZones }[] = [
    { from: 'hand', to: 'sidelined' },
    { from: 'hand', to: 'removal' },
    { from: 'sidelined', to: 'removal' },
    { from: 'frontLine', to: 'sidelined' },
    { from: 'frontLine', to: 'removal' },
    { from: 'energyLine', to: 'sidelined' },
    { from: 'energyLine', to: 'removal' },
    { from: 'deck', to: 'sidelined' },
  ];

  transitions.forEach(({ from, to }) => {
    it(`should handle ${from} -> ${to} transition for BP modify`, () => {
      const { G, targetCard } = setupGameWithMovedCard(from);
      runDynamicBPChange(G, to as ActionZones, 'requiredEnergy', 500);

      // movedCard has requiredEnergy 4 -> 4 * 500 = 2000
      expect(resolvedBpDelta(G, targetCard)).toBe(2000);
      expect(G.activeResolution?.lastMovedCardId).toBe('moved-card');
    });
  });

  it('should maintain lastMovedCardId across intermediate non-move actions', () => {
    const { G, targetCard } = setupGameWithMovedCard('hand');
    const actions: EffectAction[] = [
      {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'sidelined',
        chosenTargets: ['moved-card'],
      },
      { type: 'draw', count: 1 }, // Intermediate action
      {
        type: 'modifyBP',
        chosenTargets: ['target-card'],
        dynamicValue: {
          source: 'lastMovedCard',
          attribute: 'power',
          multiplier: 0.5,
        },
      },
    ];
    executeActions(G, actions, 'source-id', '0');

    // movedCard power 4000 -> 4000 * 0.5 = 2000
    expect(resolvedBpDelta(G, targetCard)).toBe(2000);
  });

  it('should update lastMovedCardId if a second card moves', () => {
    const G = createTestGameState();
    const card1 = createTestCard({ gameCardId: 'card-1', requiredEnergy: 2 });
    const card2 = createTestCard({ gameCardId: 'card-2', requiredEnergy: 5 });
    const targetCard = createTestCard({ gameCardId: 'target-card' });

    G.playerField.hand = [card1, card2];
    G.playerField.frontLine = [targetCard];
    G.activeResolution = { playerId: '0', sourceCardId: 'source' };

    const actions: EffectAction[] = [
      {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'sidelined',
        chosenTargets: ['card-1'],
      },
      {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'sidelined',
        chosenTargets: ['card-2'],
      },
      {
        type: 'modifyBP',
        chosenTargets: ['target-card'],
        dynamicValue: { source: 'lastMovedCard', attribute: 'requiredEnergy', multiplier: 100 },
      },
    ];

    executeActions(G, actions, 'source', '0');

    // Should use card-2's requiredEnergy (5) -> 500
    expect(resolvedBpDelta(G, targetCard)).toBe(500);
    expect(G.activeResolution?.lastMovedCardId).toBe('card-2');
  });
});

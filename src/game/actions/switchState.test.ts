import { describe, it, expect } from 'vitest';
import { SwitchStateAction } from '@core-types';
import { switchStateHandler } from './switchState';
import { createTestGameState, createTestCard } from '../test/factories';

describe('switchStateHandler', () => {
  it.each([
    { current: 0, expected: 2 },
    { current: 1, expected: 2 },
    { current: 2, expected: 2 },
    { current: 3, expected: 3 },
  ])(
    'sets a minimum duration of 2 for freeze (from $current to $expected)',
    ({ current, expected }) => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'card-1', restForDuration: current });
      G.playerField.frontLine = [card];

      const action: SwitchStateAction = {
        type: 'switchState',
        target: 'self',
        state: 'freeze',
      };

      switchStateHandler(G, action, 'card-1', '0', 0);

      expect(card.restForDuration).toBe(expected);
    },
  );

  it('should decrement restForDuration when value is "active" and card is resting', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'card-1', restForDuration: 2 });
    G.playerField.frontLine = [card];

    const action: SwitchStateAction = {
      type: 'switchState',
      target: 'self',
      state: 'active',
    };

    // First activation attempt: 2 -> 1
    switchStateHandler(G, action, 'card-1', '0', 0);
    expect(card.restForDuration).toBe(1);

    // Second activation attempt: 1 -> 0
    switchStateHandler(G, action, 'card-1', '0', 0);
    expect(card.restForDuration).toBe(0);

    // Third activation attempt: 0 -> 0 (remains active)
    switchStateHandler(G, action, 'card-1', '0', 0);
    expect(card.restForDuration).toBe(0);
  });

  it('should not allow "resting" to shorten "freeze"', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'card-1', restForDuration: 2 });
    G.playerField.frontLine = [card];

    const action: SwitchStateAction = {
      type: 'switchState',
      target: 'self',
      state: 'resting',
    };

    switchStateHandler(G, action, 'card-1', '0', 0);

    expect(card.restForDuration).toBe(2); // Should remain 2, not reset to 1
  });

  it('should set restForDuration to 1 when value is "resting" and card is active', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'card-1', restForDuration: 0 });
    G.playerField.frontLine = [card];

    const action: SwitchStateAction = {
      type: 'switchState',
      target: 'self',
      state: 'resting',
    };

    switchStateHandler(G, action, 'card-1', '0', 0);

    expect(card.restForDuration).toBe(1);
  });

  it('should trigger "cardRested" event when switching to resting or freeze', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'card-1', restForDuration: 0 });
    G.playerField.frontLine = [card];

    const action: SwitchStateAction = {
      type: 'switchState',
      target: 'self',
      state: 'freeze',
    };

    switchStateHandler(G, action, 'card-1', '0', 0);

    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'cardRested',
        cardId: 'card-1',
        zoneChangeCause: expect.objectContaining({
          category: 'ability',
          sourceCardId: 'card-1',
          sourcePlayerId: '0',
        }),
      }),
    );
  });

  it('should switch cards referenced by a saved result key', () => {
    const G = createTestGameState({
      activeResolution: {
        playerId: '0',
        savedActionResults: {
          chosen: ['card-1'],
        },
      },
    });
    const card = createTestCard({ gameCardId: 'card-1', restForDuration: 1 });
    G.playerField.frontLine = [card];

    const action: SwitchStateAction = {
      type: 'switchState',
      target: 'savedResult',
      resultKey: 'chosen',
      state: 'active',
    };

    switchStateHandler(G, action, 'source-card', '0', 0);

    expect(card.restForDuration).toBe(0);
  });

  it('saves only actual rests among the controller’s cards with the declared affinity', () => {
    const G = createTestGameState({
      activeResolution: {
        playerId: '0',
        savedAffinityResults: { school: 'northpoint high school' },
      },
    });
    const active = createTestCard({
      gameCardId: 'active',
      affinities: 'Northpoint High School | Setter',
      restForDuration: 0,
    });
    const rested = createTestCard({
      gameCardId: 'rested',
      affinities: 'Northpoint High School',
      restForDuration: 1,
    });
    const different = createTestCard({
      gameCardId: 'different',
      affinities: 'Northpoint High School Alumni',
      restForDuration: 0,
    });
    G.playerField.frontLine = [active, rested, different];

    const result = switchStateHandler(
      G,
      {
        type: 'switchState',
        target: 'all',
        state: 'resting',
        affinityResultKey: 'school',
        resultKey: 'rested',
        restrictions: { targetField: 'self', type: 'character' },
      },
      'source',
      '0',
      0,
    );

    expect(result).toBe(1);
    expect(G.activeResolution?.savedActionResults?.rested).toEqual(['active']);
    expect(different.restForDuration).toBe(0);
  });
});

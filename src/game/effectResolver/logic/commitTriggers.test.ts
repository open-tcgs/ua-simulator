import { GameState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { commitTriggers } from './commitTriggers';
import { createTestGameState, createTestTriggerBuffer } from '../../test/factories';

describe('commitTriggers', () => {
  const createInitialState = (): GameState =>
    createTestGameState({
      triggerBuffer: [],
      pendingAbilities: [],
      stage: 'main',
    });

  it('should return triggered: false if buffer is empty', () => {
    const G = createInitialState();
    expect(commitTriggers(G, '0')).toEqual({
      needsOrdering: false,
      orderingPlayerId: null,
      triggered: false,
    });
  });

  it('should commit single trigger directly', () => {
    const G = createInitialState();
    const trigger = createTestTriggerBuffer({ playerId: '0' });
    G.triggerBuffer = [trigger];
    const result = commitTriggers(G, '0');
    expect(result.triggered).toBe(true);
    expect(result.needsOrdering).toBe(false);
    expect(G.pendingAbilities).toHaveLength(1);
    expect(G.triggerBuffer).toHaveLength(0);
  });

  it('should auto-commit multiple passive triggers for same player', () => {
    const G = createInitialState();
    G.triggerBuffer = [
      createTestTriggerBuffer({
        playerId: '0',
        ability: { id: '1', actions: [], timing: 'onPlayed' },
      }),
      createTestTriggerBuffer({
        playerId: '0',
        ability: { id: '2', actions: [], timing: 'onPlayed' },
      }),
    ];
    const result = commitTriggers(G, '0');
    expect(result.triggered).toBe(true);
    expect(result.needsOrdering).toBe(false);
    expect(G.pendingAbilities).toHaveLength(2);
    expect(G.triggerBuffer).toHaveLength(0);
  });

  it.each(['onTrigger', 'onPlayed'] as const)(
    'orders simultaneous %s abilities even when neither is interactive',
    (timing) => {
      const G = createInitialState();
      G.triggerBuffer = [
        createTestTriggerBuffer({
          playerId: '0',
          sourceCardId: 'life-1',
          ability: { id: '1', actions: [], timing },
        }),
        createTestTriggerBuffer({
          playerId: '0',
          sourceCardId: 'life-2',
          ability: { id: '2', actions: [], timing },
        }),
      ];

      const result = commitTriggers(G, '0');

      expect(result).toEqual({ needsOrdering: true, orderingPlayerId: '0', triggered: true });
      expect(G.triggerBufferPlayerId).toBe('0');
      expect(G.pendingAbilities).toHaveLength(0);
    },
  );

  it('should return needsOrdering: true if multiple triggers include interactive', () => {
    const G = createInitialState();
    G.triggerBuffer = [
      createTestTriggerBuffer({
        playerId: '0',
        sourceCardId: 'card-1',
        ability: { id: '1', actions: [], timing: 'onPlayed' },
      }),
      createTestTriggerBuffer({
        playerId: '0',
        sourceCardId: 'card-2',
        ability: { id: '2', optional: true, actions: [], timing: 'onPlayed' },
      }),
    ];
    const result = commitTriggers(G, '0');
    expect(result.triggered).toBe(true);
    expect(result.needsOrdering).toBe(true);
    expect(result.orderingPlayerId).toBe('0');
    expect(G.triggerBufferPlayerId).toBe('0');
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it.each([
    ['energyLine', true],
    ['hand', false],
  ] as const)(
    'checks for phase-end ordering for mandatory moves to %s',
    (destinationZone, order) => {
      const G = createInitialState();
      G.triggerBuffer = ['first-source', 'second-source'].map((sourceCardId) =>
        createTestTriggerBuffer({
          playerId: '0',
          sourceCardId,
          ability: {
            id: 'phase-end-move',
            timing: 'onCombatPhaseEnd',
            actions: [{ type: 'moveToZone', target: 'self', destinationZone }],
          },
        }),
      );

      expect(commitTriggers(G, '0').needsOrdering).toBe(order);
    },
  );

  it('auto-commits interactive abilities from one card in their printed order', () => {
    const G = createInitialState();
    G.triggerBuffer = [
      createTestTriggerBuffer({
        playerId: '0',
        sourceCardId: 'sampleScout',
        ability: { id: 'draw-first', optional: true, actions: [], timing: 'onAttack' },
      }),
      createTestTriggerBuffer({
        playerId: '0',
        sourceCardId: 'sampleScout',
        ability: {
          id: 'buff-second',
          actions: [{ type: 'modifyBP', target: 'choice', amount: 500 }],
          timing: 'onAttack',
        },
      }),
    ];

    expect(commitTriggers(G, '0')).toEqual({
      needsOrdering: false,
      orderingPlayerId: null,
      triggered: true,
    });
    expect(G.pendingAbilities.map((pending) => pending.ability.id)).toEqual([
      'draw-first',
      'buff-second',
    ]);
  });
});

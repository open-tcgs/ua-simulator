import { createTestCard } from '../../test/factories';
import { describe, it, expect } from 'vitest';
import { resolvePendingAbilityQueue } from './pendingAbility';
import { createTestGameState } from '../../test/factories';

describe('Effect Resolver State Machine', () => {
  it('Phase transitions: cost Ã¢â€ â€™ preamble Ã¢â€ â€™ iterate Ã¢â€ â€™ complete (Happy path)', () => {
    const G = createTestGameState();
    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: 'source-1',
        ability: {
          id: 'ab-1',
          timing: 'onPlayed',
          actions: [
            {
              type: 'draw',
              targetPlayer: 'self',
              count: 1,
            },
          ],
        },
      },
    ];

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('COMPLETE');
    expect(G.activeResolution).toBeUndefined();
    expect(G.pendingAbilities.length).toBe(0);
    // Hand size: 7 initial + 1 from draw = 8
    expect(G.playerField.hand.length).toBe(8);
  });

  it('Interactive cost sets CHECKING_COST', () => {
    const G = createTestGameState();
    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: 'source-1',
        ability: {
          id: 'ab-1',
          timing: 'activateMain',
          cost: {
            discardRestrictions: {},
          },
          actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
        },
      },
    ];

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    expect(G.activeResolution?.phase).toBe('CHECKING_COST');
    expect(result.status === 'WAITING_FOR_INPUT' && result.stage).toBe('pickAbilityTarget');
  });

  it('Interactive action pauses at correct phase: ITERATING_ACTIONS', () => {
    const G = createTestGameState();
    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: 'source-1',
        ability: {
          id: 'ab-1',
          timing: 'onPlayed',
          actions: [
            {
              type: 'sideline',
              target: 'choice',
              restrictions: { zones: ['frontLine'] },
            },
          ],
        },
      },
    ];

    const target = createTestCard({ color: 'red' });
    target.gameCardId = 'target-1';
    G.playerField.frontLine = [target];

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    expect(G.activeResolution?.phase).toBe('ITERATING_ACTIONS');
    expect(result.status === 'WAITING_FOR_INPUT' && result.stage).toBe('pickAbilityTarget');
  });

  it('Multi-ability queue drains in order', () => {
    const G = createTestGameState();
    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: 's1',
        ability: {
          id: 'a1',
          timing: 'onPlayed',
          actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
        },
      },
      {
        playerId: '0',
        sourceCardId: 's2',
        ability: {
          id: 'a2',
          timing: 'onPlayed',
          actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
        },
      },
    ];

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('COMPLETE');
    expect(G.playerField.hand.length).toBe(9); // 7 + 1 + 1
  });

  it('actionIndex preserves original actions: actions.length unchanged after resolution', () => {
    const G = createTestGameState();
    const actions = [{ type: 'draw' as const, targetPlayer: 'self' as const, count: 1 }];
    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: 'source-1',
        ability: {
          id: 'ab-1',
          timing: 'onPlayed',
          actions: [...actions],
        },
      },
    ];

    const abilityRef = G.pendingAbilities[0].ability;
    resolvePendingAbilityQueue(G, '0');
    expect(abilityRef.actions.length).toBe(1);
  });

  it('Choice branch sets CHOOSING_BRANCH', () => {
    const G = createTestGameState();
    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: 'source-1',
        ability: {
          id: 'ab-1',
          timing: 'onPlayed',
          actions: [],
          choices: [
            { id: 'c1', description: 'choice 1', actions: [] },
            { id: 'c2', description: 'choice 2', actions: [] },
          ],
        },
      },
    ];

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    expect(G.activeResolution?.phase).toBe('CHOOSING_BRANCH');
    expect(result.status === 'WAITING_FOR_INPUT' && result.stage).toBe('pickAbilityChoice');
  });

  it('Optional ability sets AWAITING_OPTIONAL_CONFIRM', () => {
    const G = createTestGameState();
    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: 'source-1',
        ability: {
          id: 'ab-1',
          timing: 'onTurnStart',
          optional: true,
          actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
        },
      },
    ];

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    expect(G.activeResolution?.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
    expect(result.status === 'WAITING_FOR_INPUT' && result.stage).toBe('resolveAbilities');
  });

  it('Edge: empty queue with stale activeResolution cleanup works', () => {
    const G = createTestGameState();
    G.pendingAbilities = [];
    G.activeResolution = { phase: 'ITERATING_ACTIONS' };

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('COMPLETE');
    expect(G.activeResolution).toBeUndefined();
  });

  it('Player 2 symmetry: Happy path', () => {
    const G = createTestGameState();
    G.playerTwoId = '1';
    G.pendingAbilities = [
      {
        playerId: '1',
        sourceCardId: 'source-1',
        ability: {
          id: 'ab-1',
          timing: 'onPlayed',
          actions: [
            {
              type: 'draw',
              targetPlayer: 'self',
              count: 1,
            },
          ],
        },
      },
    ];

    const result = resolvePendingAbilityQueue(G, '1');
    expect(result.status).toBe('COMPLETE');
    expect(G.playerTwoField.hand.length).toBe(8);
  });

  it('Player 2 symmetry: Interactive choice', () => {
    const G = createTestGameState();
    G.playerTwoId = '1';
    G.pendingAbilities = [
      {
        playerId: '1',
        sourceCardId: 'source-1',
        ability: {
          id: 'ab-1',
          timing: 'onPlayed',
          actions: [],
          choices: [
            { id: 'c1', description: 'choice 1', actions: [] },
            { id: 'c2', description: 'choice 2', actions: [] },
          ],
        },
      },
    ];

    const result = resolvePendingAbilityQueue(G, '1');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    expect(result.playerId).toBe('1');
    expect(G.activeResolution?.phase).toBe('CHOOSING_BRANCH');
  });

  it('Player 2 symmetry: AWAITING_OPTIONAL_CONFIRM', () => {
    const G = createTestGameState();
    G.playerTwoId = '1';

    // Test optional for P2
    G.pendingAbilities = [
      {
        playerId: '1',
        sourceCardId: 'source-1',
        ability: {
          id: 'ab-1',
          timing: 'onTurnStart',
          optional: true,
          actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
        },
      },
    ];

    const result = resolvePendingAbilityQueue(G, '1');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    expect(result.playerId).toBe('1');
    expect(G.activeResolution?.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
  });
});

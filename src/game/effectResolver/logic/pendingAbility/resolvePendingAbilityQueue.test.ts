import { Card, CardAbility } from '@core-types';
import { describe, it, expect } from 'vitest';
import { resolvePendingAbilityQueue } from '../index';
import { executeActions } from '../../execute';
import { createTestAbility, createTestCard, createTestGameState } from '../../../test/factories';

describe('resolvePendingAbilityQueue Orchestrator', () => {
  it('should return COMPLETE if no pending abilities and no pending play card', () => {
    const G = createTestGameState();
    G.pendingAbilities = [];
    G.pendingPlayCard = undefined;

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('COMPLETE');
  });

  it('should return WAITING_FOR_INPUT if pendingPlayCard exists', () => {
    const G = createTestGameState();
    G.pendingAbilities = [];
    G.pendingPlayCard = {
      cardId: 'test-card',
      resting: false,
      playerId: '0',
      fromZone: 'hand',
    };

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    if (result.status === 'WAITING_FOR_INPUT') {
      expect(result.stage).toBe('resolveAbilities');
    }
  });

  it('should return WAITING_FOR_INPUT if pendingPlayCard has targetZone (replacement)', () => {
    const G = createTestGameState();
    G.pendingAbilities = [];
    G.pendingPlayCard = {
      cardId: 'test-card',
      resting: false,
      playerId: '0',
      fromZone: 'hand',
      targetZone: 'frontLine',
    };

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    if (result.status === 'WAITING_FOR_INPUT') {
      expect(result.stage).toBe('pickFieldReplacement');
    }
  });

  it('should transition to pickAbilityTarget if action requires targets', () => {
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

    const targetCard = createTestCard({ color: 'blue' });
    targetCard.gameCardId = 'target-1';
    G.playerField.frontLine = [targetCard];

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    if (result.status === 'WAITING_FOR_INPUT') {
      expect(result.stage).toBe('pickAbilityTarget');
      expect(G.activeResolution?.phase).toBe('ITERATING_ACTIONS');
    }
  });

  it('should auto-resolve if action target is self', () => {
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
    // It should resolve the action and then return COMPLETE (since no more actions/abilities)
    expect(result.status).toBe('COMPLETE');
    expect(G.playerField.hand.length).toBe(8); // 7 standard + 1 after draw
  });

  it('should transition to resolveAbilities if ability is optional', () => {
    const G = createTestGameState();
    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: 'source-1',
        ability: {
          id: 'ab-1',
          timing: 'onTurnStart',
          optional: true,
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
    expect(result.status).toBe('WAITING_FOR_INPUT');
    if (result.status === 'WAITING_FOR_INPUT') {
      expect(result.stage).toBe('resolveAbilities');
      expect(G.activeResolution?.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
    }
  });

  it('should auto-resolve a preconfirmed optional ability', () => {
    const G = createTestGameState();
    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: 'source-1',
        ability: {
          id: 'ab-1',
          timing: 'onCombatPhaseEnd',
          optional: true,
          actions: [
            {
              type: 'draw',
              targetPlayer: 'self',
              count: 1,
            },
          ],
        },
        context: {
          playerId: '0',
          preconfirmedOptional: true,
        },
      },
    ];

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('COMPLETE');
    expect(G.playerField.hand.length).toBe(8);
  });

  it('should resolve optional ability if activeResolution is set', () => {
    const G = createTestGameState();
    const ability: CardAbility = {
      id: 'ab-1',
      timing: 'onTurnStart',
      optional: true,
      actions: [
        {
          type: 'draw',
          targetPlayer: 'self',
          count: 1,
        },
      ],
    };
    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: 'source-1',
        costPaid: true,
        ability,
      },
    ];
    G.activeResolution = {
      phase: 'AWAITING_OPTIONAL_CONFIRM',
      ability,
      sourceCardId: 'source-1',
      playerId: '0',
      targets: [],
      pendingActions: [...ability.actions],
    };

    const result = resolvePendingAbilityQueue(G, '0');
    expect(result.status).toBe('COMPLETE');
    expect(G.playerField.hand.length).toBe(8);
  });

  it('Recursion Bug: should not crash when a duringYourTurn ability modifies BP', () => {
    const G = createTestGameState();
    const playerId = '0';

    // Create a card with a duringYourTurn ability that modifies BP
    const card: Card = {
      ...createTestCard(),
      gameCardId: 'card-1',
      power: 3000,
      abilities: [
        {
          id: 'recursive-ability',
          timing: 'duringYourTurn',
          conditions: [
            {
              type: 'cardExists',
              count: 1,
              operator: '>=',
            },
          ],
          actions: [
            {
              type: 'modifyBP',
              target: 'self',
              amount: 500,
            },
          ],
        },
      ],
      // Ensure all required fields for a Card POJO are present as per architect rules
      tempAbilities: [],
      tempKeywords: {},
      keywords: {},
      tempBP: 0,
      isRaided: false,
      raidTargets: [],
      raidedCard: undefined,
    };

    G.playerField.frontLine[0] = card;

    // Trigger a BP modification that should trigger the passive re-evaluation
    const initialAction = {
      type: 'modifyBP' as const,
      target: 'self' as const,
      value: 100,
    };

    // This should NOT throw "too much recursion"
    expect(() => {
      executeActions(G, [initialAction], 'card-1', playerId);
    }).not.toThrow();
  });

  it('resolves non-interactive remaining looked-card placement after a moveLookedCards selection without crashing', () => {
    const selected = createTestCard({ gameCardId: 'selected-card' });
    const remaining = createTestCard({ gameCardId: 'remaining-card' });
    const G = createTestGameState();

    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: 'source-1',
        ability: createTestAbility({
          actions: [
            {
              type: 'lookAtTopDeck',
              lookId: 'look-1',
              count: 2,
              visibility: 'look',
            },
            {
              type: 'moveLookedCards',
              lookId: 'look-1',
              destination: 'hand',
              selectionMin: 0,
              selectionMax: 1,
            },
            {
              type: 'placeRemainingLookedCards',
              lookId: 'look-1',
              destination: 'sidelined',
              orderMode: 'keep',
            },
          ],
        }),
      },
    ];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: 'source-1',
      ability: G.pendingAbilities[0].ability,
      actionIndex: 2,
      lastActionResultCount: 1,
      targets: [],
      pendingActions: [],
      activeDeckWindowId: 'look-1',
      deckWindows: {
        'look-1': {
          lookId: 'look-1',
          visibility: 'look',
          sourceZone: 'deck',
          cards: [remaining],
          exposedCardIds: ['selected-card', 'remaining-card'],
          selectedCards: [selected],
          selectedCardIds: ['selected-card'],
          selectedCount: 1,
          remainingCardIds: ['remaining-card'],
          orderedBucketResults: [
            {
              bucket: 'selected',
              destination: 'hand',
              cardIds: ['selected-card'],
              orderMode: 'keep',
            },
          ],
        },
      },
    };

    expect(() => resolvePendingAbilityQueue(G, '0', 1)).not.toThrow();
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['remaining-card']);
    expect(G.activeResolution).toBeUndefined();
    expect(G.pendingAbilities).toHaveLength(0);
  });
});

describe('Player 2 queued event card zoning', () => {
  it('should move Player 2s event card to Player 2s sideline after queued resolution', () => {
    const eventCard = createTestCard({
      gameCardId: 'event-1',
      type: 'event',
      abilities: [
        {
          id: 'ability-1',
          timing: 'onPlayed',
          actions: [{ type: 'draw' }],
        },
      ],
    });

    const G = createTestGameState();
    // Setting up Player 2 (ID '1')
    G.playerTwoField.hand = [eventCard];

    // Manually simulate playing the card from hand
    G.playerTwoField.hand = [];
    G.resolution = [eventCard];
    G.pendingAbilities.push({
      ability: eventCard.abilities[0],
      sourceCardId: 'event-1',
      playerId: '1', // Played by player 2
      context: { playerId: '1' },
      costPaid: true,
      defaultDestinationZone: 'sidelined',
    });

    // Resolve the queue
    resolvePendingAbilityQueue(G, '1');

    // Check where the card ended up
    expect(G.playerTwoField.sidelined.some((c) => c.gameCardId === 'event-1')).toBe(true);
    expect(G.playerField.sidelined.some((c) => c.gameCardId === 'event-1')).toBe(false);
  });
});

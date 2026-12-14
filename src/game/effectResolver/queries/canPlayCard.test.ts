import { describe, it, expect } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { canPlayCard } from './canPlayCard';

describe('canPlayCard - event target requirements', () => {
  it.each(['sideline', 'opening-move'] as const)(
    'uses the quoted AP debit for target taxes (%s)',
    (mode) => {
      const G = createTestGameState();
      const field = G.playerField;
      const event = createTestCard({
        type: 'event',
        requiredEnergy: 0,
        apCost: 1,
        abilities: [
          {
            id: 'required-sideline',
            timing: 'onPlayed',
            requireLegalOpeningTarget: mode === 'opening-move' ? true : undefined,
            actions: [
              mode === 'sideline'
                ? {
                    type: 'sideline',
                    target: 'opponentChoice',
                    requiresTargetOnEventPlay: true,
                    restrictions: { zones: ['frontLine'], minSelection: 1 },
                  }
                : {
                    type: 'moveToZone',
                    target: 'opponentChoice',
                    destinationZone: 'hand',
                    restrictions: {
                      zones: ['frontLine'],
                      targetField: 'opponent',
                      minSelection: 1,
                    },
                  },
            ],
          },
        ],
      });
      field.apAvailable = 1;
      field.hand = [event];
      G.playerTwoField.frontLine = [
        createTestCard({
          abilities: [
            {
              id: 'targeting-tax',
              timing: 'continuous',
              actions: [],
              protection: [
                {
                  sources: ['event'],
                  actions: ['choose'],
                  sourceOwner: 'opponent',
                  sourcePlayZones: mode === 'opening-move' ? ['hand'] : undefined,
                  enforcement: { mode: 'tax', cost: { ap: 1 } },
                },
              ],
            },
          ],
        }),
      ];
      const normal = { sourceZone: 'hand' };
      expect(canPlayCard(G, field, event, '0', normal)).toBe(false);
      expect(canPlayCard(G, field, event, '0', normal, { apCost: 0, energyCost: 0 })).toBe(true);
      expect(canPlayCard(G, field, event, '0', { ...normal, ignoreAp: true })).toBe(true);
      if (mode === 'opening-move') {
        expect(canPlayCard(G, field, event, '0', { ...normal, sourceZone: 'removal' })).toBe(true);
      }
      expect(field.apAvailable).toBe(1);
    },
  );

  it.each([0, 2])('checks the opening field selection minimum %s before a choice', (minimum) => {
    const G = createTestGameState();
    const field = G.playerField;
    const event = createTestCard({
      type: 'event',
      requiredEnergy: 0,
      apCost: 1,
      abilities: [
        {
          id: 'select-then-choose',
          timing: 'onPlayed',
          resolveActionsBeforeChoice: true,
          actions: [
            {
              type: 'chooseTarget',
              target: 'opponentChoice',
              restrictions: {
                zones: ['frontLine'],
                targetField: 'opponent',
                minSelection: minimum,
                maxSelection: 2,
                bpMax: 5000,
              },
            },
          ],
          choices: [{ id: 'finish', description: 'Finish', actions: [] }],
        },
      ],
    });
    field.apAvailable = 1;
    field.hand = [event];
    const eligible = createTestCard({ gameCardId: 'eligible', power: 5000 });
    const ineligible = createTestCard({ gameCardId: 'ineligible', power: 5500 });
    G.playerTwoField.frontLine = [eligible, ineligible];
    const canUseEvent = () => canPlayCard(G, field, event, '0', { sourceZone: 'hand' });

    expect(canUseEvent()).toBe(minimum === 0);
    G.playerTwoField.frontLine.push(createTestCard({ gameCardId: 'another', power: 4500 }));
    expect(canUseEvent()).toBe(true);
  });

  it.each([
    { turnPlayerId: '0', expected: true },
    { turnPlayerId: '1', expected: false },
  ])(
    'uses the enclosing turn player for effect play: $turnPlayerId',
    ({ turnPlayerId, expected }) => {
      const G = createTestGameState({ activeResolution: { playerId: '0', turnPlayerId } });
      const event = createTestCard({
        type: 'event',
        requiredEnergy: 0,
        apCost: 0,
        abilities: [
          {
            id: 'required-sideline',
            timing: 'onPlayed',
            actions: [
              {
                type: 'sideline',
                target: 'opponentChoice',
                requiresTargetOnEventPlay: true,
                restrictions: { zones: ['frontLine'], minSelection: 1, bpMax: 3000 },
              },
            ],
          },
        ],
      });
      G.playerField.hand = [event];
      G.playerTwoField.frontLine = [
        createTestCard({
          gameCardId: 'own-turn-boost',
          power: 3000,
          abilities: [
            {
              id: 'own-turn-boost',
              timing: 'duringYourTurn',
              actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
            },
          ],
        }),
      ];

      expect(canPlayCard(G, G.playerField, event, '0', { sourceZone: 'hand' })).toBe(expected);
    },
  );

  it.each([true, undefined] as const)(
    'checks the declared minimum before play when the action opts in: %s',
    (requiresTargetOnEventPlay) => {
      const G = createTestGameState();
      const field = G.playerField;
      const event = createTestCard({
        type: 'event',
        requiredEnergy: 0,
        apCost: 1,
        abilities: [
          {
            id: 'sideline-on-play',
            timing: 'onPlayed',
            actions: [
              {
                type: 'sideline',
                target: 'opponentChoice',
                requiresTargetOnEventPlay,
                restrictions: { zones: ['frontLine'], minSelection: 1, maxSelection: 1 },
              },
            ],
          },
        ],
      });
      field.apAvailable = 1;
      field.hand = [event];
      const check = () => canPlayCard(G, field, event, '0', { sourceZone: 'hand' });

      expect(check()).toBe(!requiresTargetOnEventPlay);
      G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'opponent' })];
      expect(check()).toBe(true);
      expect(field.apAvailable).toBe(1);
      expect(field.hand).toEqual([event]);
    },
  );
});

describe('canPlayCard - matching energy', () => {
  it('requires enough energy in the printed color without spending it', () => {
    const G = createTestGameState();
    const field = G.playerField;
    const card = createTestCard({ color: 'yellow', requiredEnergy: 4, apCost: 1 });
    field.apAvailable = 1;
    field.energyLine = [
      createTestCard({ color: 'purple', energyGeneration: 2 }),
      createTestCard({ color: 'yellow', energyGeneration: 2, restForDuration: 1 }),
    ];
    field.energyAvailable = 4;

    expect(canPlayCard(G, field, card, '0')).toBe(false);
    expect(canPlayCard(G, field, card, '0', { ignoreAp: true })).toBe(false);
    expect(canPlayCard(G, field, card, '0', { ignoreEnergy: true })).toBe(true);

    field.energyLine.push(createTestCard({ color: 'yellow', energyGeneration: 2 }));
    expect(canPlayCard(G, field, card, '0')).toBe(true);
    expect(field.apAvailable).toBe(1);
    expect(field.energyLine).toHaveLength(3);
  });
});

describe('canPlayCard - ignoreEnergy', () => {
  it('should return true if ignoreEnergy is set, even if player lacks energy', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'test-card',
      requiredEnergy: 4,
    });

    // Player has 0 energy
    G.playerField.energyAvailable = 0;
    G.playerField.apAvailable = 1;

    // Normal play check should fail
    expect(canPlayCard(G, G.playerField, card, '0')).toBe(false);

    // Set ignoreEnergy in global state
    G.pendingPlayCard = {
      cardId: 'test-card',
      playerId: '0',
      fromZone: 'sidelined',
      ignoreEnergy: true,
      resting: false,
    };

    // Check with ignoreEnergy
    expect(canPlayCard(G, G.playerField, card, '0')).toBe(true);
  });

  it('should still respect AP cost even if ignoreEnergy is set', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'test-card',
      requiredEnergy: 4,
    });

    G.playerField.energyAvailable = 0;
    G.playerField.apAvailable = 0; // 0 AP

    G.pendingPlayCard = {
      cardId: 'test-card',
      playerId: '0',
      fromZone: 'sidelined',
      ignoreEnergy: true,
      resting: false,
    };

    expect(canPlayCard(G, G.playerField, card, '0')).toBe(false);
  });

  it('should return true if ignoreAp is set, even if player lacks AP', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'test-card',
      apCost: 1,
      requiredEnergy: 0,
    });

    G.playerField.energyAvailable = 0;
    G.playerField.apAvailable = 0;

    G.pendingPlayCard = {
      cardId: 'test-card',
      playerId: '0',
      fromZone: 'sidelined',
      ignoreAp: true,
      resting: false,
    };

    expect(canPlayCard(G, G.playerField, card, '0')).toBe(true);
  });

  it('should still respect energy cost even if ignoreAp is set', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'test-card',
      apCost: 1,
      requiredEnergy: 4,
    });

    G.playerField.energyAvailable = 0;
    G.playerField.apAvailable = 0;

    G.pendingPlayCard = {
      cardId: 'test-card',
      playerId: '0',
      fromZone: 'sidelined',
      ignoreAp: true,
      resting: false,
    };

    expect(canPlayCard(G, G.playerField, card, '0')).toBe(false);
  });
});

describe('canPlayCard - named event use', () => {
  it('returns false for a hand event whose on-play named OPT was already used this turn', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'named-event',
      type: 'event',
      requiredEnergy: 0,
      apCost: 1,
      abilities: [
        {
          id: 'named-event-onPlayed',
          timing: 'onPlayed',
          description: 'You can only use one <Named Event> card per turn.',
          namedOPT: 'Named Event',
          actions: [],
        },
      ],
    });

    G.playerField.apAvailable = 1;
    G.playerField.energyAvailable = 0;
    G.turnHistory.usedNamedAbilities.push('0:Named Event');

    expect(canPlayCard(G, G.playerField, card, '0', { sourceZone: 'hand' })).toBe(false);
  });

  it('does not apply named event use checks outside hand plays', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'named-event',
      type: 'event',
      requiredEnergy: 0,
      apCost: 1,
      abilities: [
        {
          id: 'named-event-onPlayed',
          timing: 'onPlayed',
          description: 'You can only use one <Named Event> card per turn.',
          namedOPT: 'Named Event',
          actions: [],
        },
      ],
    });

    G.playerField.apAvailable = 1;
    G.playerField.energyAvailable = 0;
    G.turnHistory.usedNamedAbilities.push('0:Named Event');

    expect(canPlayCard(G, G.playerField, card, '0', { sourceZone: 'sidelined' })).toBe(true);
  });
});

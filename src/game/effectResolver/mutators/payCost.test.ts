import { GameState, CardsUnder } from '@core-types';
import { describe, it, expect } from 'vitest';
import { payCost } from './payCost';
import { createTestGameState, createTestCard, createTestAbility } from '../../test/factories';
import { executeActions } from '../execute';
import { switchStateHandler } from '../../actions/switchState';
import { recordResolvedBp } from '../../attributes/recordResolvedBp';
import { recordResolvedAbilityGrant } from './resolvedAbilityGrants';

describe('payCost', () => {
  const createInitialState = (): GameState =>
    createTestGameState({
      playerField: {
        frontLine: [],
        energyLine: [],
        sidelined: [],
        hand: [],
        deck: [],
        life: [],
        removal: [],
        apLine: [
          {
            isAvailable: true,
            isUsed: false,
            name: 'ap1',
            rarity: 'C',
            effect: '',
            cardNumber: 'AP-1',
          },
          {
            isAvailable: true,
            isUsed: false,
            name: 'ap2',
            rarity: 'C',
            effect: '',
            cardNumber: 'AP-2',
          },
        ],
        apAvailable: 2,
        energyAvailable: 0,
      },
    });

  it('should deduct AP cost', () => {
    const G = createInitialState();
    const cost = { ap: 1 };
    const result = payCost(G, cost, 'source', '0');
    expect(result).toBe(true);
    expect(G.playerField.apAvailable).toBe(1);
    expect(G.playerField.apLine[0].isUsed).toBe(true);
    expect(G.turnHistory.events).toContainEqual({
      type: 'paidAbilityAp',
      cardId: 'source',
      playerId: '0',
      amount: 1,
      phase: 'setup',
      paymentSource: 'abilityCost',
      timing: undefined,
    });
  });

  it('should return false if not enough AP', () => {
    const G = createInitialState();
    const cost = { ap: 3 };
    const result = payCost(G, cost, 'source', '0');
    expect(result).toBe(false);
    expect(G.playerField.apAvailable).toBe(2);
  });

  it('should not deduct AP in dryRun', () => {
    const G = createInitialState();
    const cost = { ap: 1 };
    const result = payCost(G, cost, 'source', '0', undefined, true);
    expect(result).toBe(true);
    expect(G.playerField.apAvailable).toBe(2);
    expect(G.playerField.apLine[0].isUsed).toBe(false);
    expect(G.turnHistory.events).toHaveLength(0);
  });

  it('moves every selected counted sideline-removal payment card', () => {
    const G = createInitialState();
    G.playerField.sidelined = [
      createTestCard({ gameCardId: 's1' }),
      createTestCard({ gameCardId: 's2' }),
      createTestCard({ gameCardId: 's3' }),
    ];

    expect(
      payCost(G, { removeFromSidelineToRemoval: { count: 2 } }, 'source', '0', ['s1', 's3']),
    ).toBe(true);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['s2']);
    expect(G.playerField.removal.map((card) => card.gameCardId)).toEqual(['s1', 's3']);
  });

  it('sidelines the selected matching field card as a cost', () => {
    const G = createInitialState();
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'source', affinities: 'Other' }),
      createTestCard({ gameCardId: 'target', affinities: 'Research Unit' }),
    ];

    expect(
      payCost(
        G,
        { sidelineTarget: { restrictions: { affinity: 'Research Unit' } } },
        'source',
        '0',
        'target',
      ),
    ).toBe(true);
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual(['source']);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['target']);
  });

  describe('returnToHand', () => {
    it('should return selected ally to hand', () => {
      const G = createInitialState();
      const ally = createTestCard({ gameCardId: 'ally1', name: 'Ally' });
      G.playerField.frontLine.push(ally);

      const cost = {
        returnToHand: {
          restrictions: { name: 'Ally' },
        },
      };

      const result = payCost(G, cost, 'source', '0', 'ally1');
      expect(result).toBe(true);
      expect(G.playerField.hand).toContainEqual(expect.objectContaining({ gameCardId: 'ally1' }));
      expect(G.playerField.frontLine).not.toContainEqual(
        expect.objectContaining({ gameCardId: 'ally1' }),
      );
    });

    it('should return source to hand as fallback if enabled and no targets found', () => {
      const G = createInitialState();
      const source = createTestCard({ gameCardId: 'source', name: 'Source' });
      G.playerField.frontLine.push(source);

      const cost = {
        returnToHand: {
          restrictions: { name: 'NonExistent' },
          fallbackSelf: true,
        },
      };

      const result = payCost(G, cost, 'source', '0');
      expect(result).toBe(true);
      expect(G.playerField.hand).toContainEqual(expect.objectContaining({ gameCardId: 'source' }));
    });

    it('should return false if no targets found and fallbackSelf is disabled', () => {
      const G = createInitialState();
      const source = createTestCard({ gameCardId: 'source', name: 'Source' });
      G.playerField.frontLine.push(source);

      const cost = {
        returnToHand: {
          restrictions: { name: 'NonExistent' },
          fallbackSelf: false,
        },
      };

      const result = payCost(G, cost, 'source', '0');
      expect(result).toBe(false);
      expect(G.playerField.hand).toHaveLength(0);
    });

    it('should respect restrictions when selecting ally', () => {
      const G = createInitialState();
      const ally1 = createTestCard({ gameCardId: 'ally1', name: 'Target' });
      const ally2 = createTestCard({ gameCardId: 'ally2', name: 'Other' });
      G.playerField.frontLine.push(ally1, ally2);

      const cost = {
        returnToHand: {
          restrictions: { name: 'Target' },
        },
      };

      // Should fail if we try to select ally2
      const resultFalse = payCost(G, cost, 'source', '0', 'ally2');
      expect(resultFalse).toBe(false);

      // Should succeed if we select ally1
      const resultTrue = payCost(G, cost, 'source', '0', 'ally1');
      expect(resultTrue).toBe(true);
      expect(G.playerField.hand).toContainEqual(expect.objectContaining({ gameCardId: 'ally1' }));
    });
  });

  describe('detachFromUnder', () => {
    it('should detach a card from under the character', () => {
      const G = createInitialState();
      const source = createTestCard({ gameCardId: 'source', name: 'Source' });
      const cardUnder = {
        ...createTestCard({ gameCardId: 'under', name: 'Under' }),
        visibility: 'public',
      };
      source.cardsUnder = [cardUnder as CardsUnder];
      G.playerField.frontLine.push(source);

      const cost = {
        detachFromUnder: {
          count: 1,
          destinationZone: 'hand' as const,
        },
      };

      const result = payCost(G, cost, 'source', '0');
      expect(result).toBe(true);
      expect(G.playerField.hand).toContainEqual(expect.objectContaining({ gameCardId: 'under' }));
      expect(source.cardsUnder).toHaveLength(0);
    });

    it('should clear isRaided if raidedCard is detached', () => {
      const G = createInitialState();
      const source = createTestCard({
        gameCardId: 'source',
        name: 'Source',
        isRaided: true,
        raidedCard: 'under',
      });
      const cardUnder = {
        ...createTestCard({ gameCardId: 'under', name: 'Under' }),
        visibility: 'public',
      };
      source.cardsUnder = [cardUnder as CardsUnder];
      G.playerField.frontLine.push(source);

      const cost = {
        detachFromUnder: {
          count: 1,
          destinationZone: 'hand' as const,
        },
      };

      payCost(G, cost, 'source', '0');
      expect(source.isRaided).toBe(false);
      expect(source.raidedCard).toBeUndefined();
    });

    it('should respect restrictions', () => {
      const G = createInitialState();
      const source = createTestCard({ gameCardId: 'source', name: 'Source' });
      const cardUnder1 = {
        ...createTestCard({ gameCardId: 'under1', name: 'Target' }),
        visibility: 'public',
      };
      const cardUnder2 = {
        ...createTestCard({ gameCardId: 'under2', name: 'Other' }),
        visibility: 'public',
      };
      source.cardsUnder = [cardUnder1 as CardsUnder, cardUnder2 as CardsUnder];
      G.playerField.frontLine.push(source);

      const cost = {
        detachFromUnder: {
          count: 1,
          destinationZone: 'hand' as const,
          restrictions: { name: 'Target' },
        },
      };

      const result = payCost(G, cost, 'source', '0');
      expect(result).toBe(true);
      expect(G.playerField.hand[0].gameCardId).toBe('under1');
      expect(source.cardsUnder).toHaveLength(1);
      expect(source.cardsUnder[0].gameCardId).toBe('under2');
    });

    it('should return ResolutionResult if detachFromUnder causes overflow', () => {
      const G = createInitialState();
      const source = createTestCard({ gameCardId: 'source', name: 'Source' });
      const cardUnder = {
        ...createTestCard({ gameCardId: 'under', name: 'Under' }),
        visibility: 'public',
      };
      source.cardsUnder = [cardUnder as CardsUnder];
      G.playerField.frontLine.push(source);

      // Fill energy line
      G.playerField.energyLine = Array(4)
        .fill(null)
        .map((_, i) => createTestCard({ gameCardId: `full-${i}`, name: 'Full' }));

      const cost = {
        detachFromUnder: {
          count: 1,
          destinationZone: 'energyLine' as const,
        },
      };

      const result = payCost(G, cost, 'source', '0');

      expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement' });
      expect(G.pendingPlayCard?.cardId).toBe('under');
      expect(source.cardsUnder).toHaveLength(1); // Not detached yet
    });

    it('should detach selected array of cards across the field when scope is field', () => {
      const G = createInitialState();
      const source = createTestCard({ gameCardId: 'source', name: 'Source' });
      const ally = createTestCard({ gameCardId: 'ally', name: 'Ally' });
      source.cardsUnder = [
        { ...createTestCard({ gameCardId: 'u1' }), visibility: 'private' } as CardsUnder,
        { ...createTestCard({ gameCardId: 'u2' }), visibility: 'private' } as CardsUnder,
      ];
      ally.cardsUnder = [
        { ...createTestCard({ gameCardId: 'u3' }), visibility: 'private' } as CardsUnder,
      ];
      G.playerField.frontLine.push(source);
      G.playerField.energyLine.push(ally);

      const cost = {
        detachFromUnder: {
          count: 2,
          destinationZone: 'sidelined' as const,
          scope: 'field' as const,
          restrictions: { visibility: 'private' as const },
        },
      };

      const result = payCost(G, cost, 'source', '0', ['u1', 'u3']);
      expect(result).toBe(true);
      expect(G.playerField.sidelined.map((c) => c.gameCardId)).toEqual(['u1', 'u3']);
      expect(source.cardsUnder.map((c) => c.gameCardId)).toEqual(['u2']);
      expect(ally.cardsUnder).toHaveLength(0);
    });

    it('should detach an under-card even when it has ability-targeting protection', () => {
      const G = createInitialState();
      const source = createTestCard({ gameCardId: 'source', name: 'Source' });
      source.cardsUnder = [
        {
          ...createTestCard({
            gameCardId: 'protected-under',
            name: 'ProtectedUnder',
          }),
          visibility: 'private',
        } as CardsUnder,
      ];
      G.playerField.frontLine.push(source);
      G.fieldEffects = [
        {
          type: 'targetingProtection',
          targetRestrictions: { name: 'ProtectedUnder' },
          protection: [{ actions: ['choose'], sourceOwner: 'any' }],
          sourceCardId: 'protector',
          playerId: '0',
          duration: 'turn',
        },
      ];

      const cost = {
        detachFromUnder: {
          count: 1,
          destinationZone: 'sidelined' as const,
          scope: 'field' as const,
          restrictions: { visibility: 'private' as const },
        },
      };

      const result = payCost(G, cost, 'source', '0', ['protected-under']);
      expect(result).toBe(true);
      expect(G.playerField.sidelined.map((c) => c.gameCardId)).toEqual(['protected-under']);
      expect(source.cardsUnder).toHaveLength(0);
    });
  });

  describe('onResting triggers during cost', () => {
    const createCardWithTrigger = (id: string, name: string) =>
      createTestCard({
        gameCardId: id,
        name,
        restForDuration: 0,
        abilities: [
          {
            id: id + '-resting',
            timing: 'onResting',
            actions: [{ type: 'draw', count: 1 }],
            optional: true,
          },
        ],
      });

    it('should trigger onResting when source card rests for cost', () => {
      const G = createInitialState();
      const source = createCardWithTrigger('source', 'Source');
      G.playerField.frontLine.push(source);

      const cost = { ap: 0, resting: true };
      payCost(G, cost, 'source', '0');

      expect(source.restForDuration).toBe(1);

      // Process events
      executeActions(G, [], 'source', '0');
      expect(G.pendingAbilities).toHaveLength(1);
      expect(G.pendingAbilities[0].ability.id).toBe('source-resting');
    });

    it('records the resolving ability controller and source on a cost rest', () => {
      const G = createInitialState();
      const source = createTestCard({ gameCardId: 'source', restForDuration: 0 });
      G.playerField.frontLine.push(source);
      G.activeResolution = {
        ability: createTestAbility({ id: 'source-ability', actions: [] }),
        playerId: '0',
        sourceCardId: 'source',
      };

      expect(payCost(G, { resting: true }, 'source', '0')).toBe(true);
      expect(G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'cardRested',
          cardId: 'source',
          zoneChangeCause: {
            category: 'cost',
            kind: 'paidCost',
            sourceCardId: 'source',
            sourcePlayerId: '0',
            sourceAbilityId: 'source-ability',
          },
        }),
      );
    });

    it('should trigger onResting when target card rests for cost', () => {
      const G = createInitialState();
      const source = createTestCard({ gameCardId: 'source', name: 'Source' });
      const target = createCardWithTrigger('target', 'Target');
      G.playerField.frontLine.push(source, target);

      const cost = { ap: 0, restTarget: { restrictions: { name: 'Target' } } };
      payCost(G, cost, 'source', '0', 'target');

      expect(target.restForDuration).toBe(1);

      // Process events
      executeActions(G, [], 'source', '0');

      expect(G.pendingAbilities).toHaveLength(1);
      expect(G.pendingAbilities[0].sourceCardId).toBe('target');
    });
  });

  describe('switchState action event-bus integration', () => {
    it('should push cardRested event when switching card to resting', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'card-1', restForDuration: 0 });
      G.playerField.frontLine.push(card);

      const action = {
        type: 'switchState' as const,
        state: 'resting' as const,
        target: 'self' as const,
      };

      switchStateHandler(G, action, 'card-1', '0', 0);

      const updatedCard = G.playerField.frontLine.find((c) => c.gameCardId === 'card-1')!;
      expect(updatedCard.restForDuration).toBe(1);
      expect(G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'cardRested',
          cardId: 'card-1',
          causeCardId: 'card-1',
          zoneChangeCause: expect.objectContaining({
            category: 'ability',
            sourcePlayerId: '0',
          }),
        }),
      );
    });

    it('should trigger onResting via event bus when executed via executeActions', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'card-1',
        restForDuration: 0,
        abilities: [
          {
            id: 'resting-trigger',
            timing: 'onResting',
            actions: [{ type: 'draw', count: 1 }],
            optional: true,
          },
        ],
      });
      G.playerField.frontLine.push(card);

      const action = {
        type: 'switchState' as const,
        state: 'resting' as const,
        target: 'self' as const,
      };

      // Execute via executeActions which should process the event
      executeActions(G, [action], 'card-1', '0');

      const updatedCard = G.playerField.frontLine.find((c) => c.gameCardId === 'card-1')!;
      expect(updatedCard.restForDuration).toBe(1);
      expect(G.pendingAbilities).toHaveLength(1);
      expect(G.pendingAbilities[0].ability.id).toBe('resting-trigger');
    });
  });

  it.each([{ selected: ['watcher', 'payment'] }, { selected: ['payment', 'watcher'] }])(
    'checks hand sideline observers after the complete cost ($selected)',
    ({ selected }) => {
      const G = createInitialState();
      const watcher = createTestCard({
        gameCardId: 'watcher',
        abilities: [2, 3].map((value) =>
          createTestAbility({
            id: 'hand-count-' + value,
            timing: 'onSidelined',
            conditions: [
              { type: 'isSource' },
              { type: 'zoneCheck', checkProperty: 'previousZone', value: 'hand' },
              { type: 'handCount', operator: '==', value, targetField: 'self' },
            ],
            actions: [{ type: 'draw', count: 1 }],
          }),
        ),
      });
      G.playerField.hand = [
        watcher,
        createTestCard({ gameCardId: 'payment' }),
        createTestCard({ gameCardId: 'left-1' }),
        createTestCard({ gameCardId: 'left-2' }),
      ];

      expect(
        payCost(G, { placeFromHandToSideline: true, sidelineCount: 2 }, 'source', '0', selected),
      ).toBe(true);
      expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['left-1', 'left-2']);
      expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(selected);
      const movements = G.turnHistory.events.filter((event) => event.type === 'movedToZone');
      const batchId = movements[0]?.zoneChangeCause?.movementBatchId;
      expect(batchId).toEqual(expect.any(String));
      expect(movements).toEqual(
        selected.map((cardId) =>
          expect.objectContaining({
            cardId,
            from: 'hand',
            to: 'sidelined',
            zoneChangeCause: expect.objectContaining({
              category: 'cost',
              movementBatchId: batchId,
            }),
          }),
        ),
      );
      expect([...G.triggerBuffer, ...G.pendingAbilities].map(({ ability }) => ability.id)).toEqual([
        'hand-count-2',
      ]);
    },
  );

  it.each([
    ['watcher', 'boosted'],
    ['boosted', 'watcher'],
  ])('cleans both cards before evaluating triggers (%s first)', (first, second) => {
    const G = createInitialState();
    const watcher = createTestCard({
      gameCardId: 'watcher',
      power: 1000,
      abilities: [
        createTestAbility({
          id: 'sees-boosted-card',
          timing: 'onSidelined',
          conditions: [
            { type: 'isSource' },
            { type: 'zoneCheck', checkProperty: 'previousZone', value: 'hand' },
            {
              type: 'cardExists',
              targetField: 'self',
              restrictions: { zones: ['sidelined'], bpMin: 3000 },
            },
          ],
          actions: [{ type: 'draw', count: 1 }],
        }),
      ],
    });
    G.playerField.hand = [watcher, createTestCard({ gameCardId: 'boosted', power: 1000 })];
    recordResolvedBp(G, {
      targetCardId: 'boosted',
      sourceCardId: 'source',
      playerId: '0',
      amount: 3000,
      duration: 'turn',
    });
    recordResolvedAbilityGrant(
      G,
      createTestAbility({
        id: 'granted-own-sideline-trigger',
        timing: 'onSidelined',
        duration: 'turn',
        conditions: [
          { type: 'isSource' },
          { type: 'zoneCheck', checkProperty: 'previousZone', value: 'hand' },
        ],
        actions: [{ type: 'draw', count: 1 }],
      }),
      { targetCardId: 'boosted', sourceCardId: 'source', playerId: '0' },
    );

    expect(
      payCost(G, { placeFromHandToSideline: true, sidelineCount: 2 }, 'source', '0', [
        first,
        second,
      ]),
    ).toBe(true);
    expect([...G.triggerBuffer, ...G.pendingAbilities].map(({ ability }) => ability.id)).toEqual([
      'granted-own-sideline-trigger',
    ]);
  });

  describe('dynamicSidelineCount', () => {
    const makeCost = () => ({
      placeFromHandToSideline: true,
      dynamicSidelineCount: {
        source: 'zoneAggregate' as const,
        zone: 'field' as const,
        targetField: 'self' as const,
        mode: 'distinct' as const,
        distinctBy: 'name' as const,
        restrictions: { affinity: "Shopkeeper's" },
        baseValue: 6,
        perCount: -1,
      },
    });

    it('should move correct number of cards from hand to sidelined', () => {
      const G = createInitialState();
      // 3 unique Shopkeeper's cards â†’ cost = 6 + 3*(-1) = 3
      G.playerField.frontLine = [
        createTestCard({ gameCardId: 'sak-1', name: 'Alpha', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-2', name: 'Agent B', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-3', name: 'Gamma', affinities: "Shopkeeper's" }),
      ];
      G.playerField.hand = [
        createTestCard({ gameCardId: 'h-1' }),
        createTestCard({ gameCardId: 'h-2' }),
        createTestCard({ gameCardId: 'h-3' }),
        createTestCard({ gameCardId: 'h-4' }),
      ];

      const cost = makeCost();
      const result = payCost(G, cost, 'source', '0');

      expect(result).toBe(true);
      expect(G.playerField.hand).toHaveLength(1);
      expect(G.playerField.sidelined).toHaveLength(3);
    });

    it('should skip payment when cost is reduced to zero', () => {
      const G = createInitialState();
      // 6 unique Shopkeeper's cards â†’ cost = 6 + 6*(-1) = 0
      G.playerField.frontLine = [
        createTestCard({ gameCardId: 'sak-1', name: 'A', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-2', name: 'B', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-3', name: 'C', affinities: "Shopkeeper's" }),
      ];
      G.playerField.energyLine = [
        createTestCard({ gameCardId: 'sak-4', name: 'D', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-5', name: 'E', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-6', name: 'F', affinities: "Shopkeeper's" }),
      ];
      G.playerField.hand = [
        createTestCard({ gameCardId: 'h-1' }),
        createTestCard({ gameCardId: 'h-2' }),
      ];

      const cost = makeCost();
      const result = payCost(G, cost, 'source', '0');

      expect(result).toBe(true);
      expect(G.playerField.hand).toHaveLength(2);
      expect(G.playerField.sidelined).toHaveLength(0);
    });

    it('should move selected cards when selectedCardId array is provided', () => {
      const G = createInitialState();
      // 2 unique Shopkeeper's cards â†’ cost = 6 + 2*(-1) = 4
      G.playerField.frontLine = [
        createTestCard({ gameCardId: 'sak-1', name: 'Alpha', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-2', name: 'Agent B', affinities: "Shopkeeper's" }),
      ];
      G.playerField.hand = [
        createTestCard({ gameCardId: 'h-1' }),
        createTestCard({ gameCardId: 'h-2' }),
        createTestCard({ gameCardId: 'h-3' }),
        createTestCard({ gameCardId: 'h-4' }),
        createTestCard({ gameCardId: 'h-5' }),
      ];

      const cost = makeCost();
      const result = payCost(G, cost, 'source', '0', ['h-1', 'h-3', 'h-4', 'h-5']);

      expect(result).toBe(true);
      expect(G.playerField.hand).toHaveLength(1);
      expect(G.playerField.hand[0].gameCardId).toBe('h-2');
      expect(G.playerField.sidelined).toHaveLength(4);
      expect(G.playerField.sidelined.map((c) => c.gameCardId)).toEqual(
        expect.arrayContaining(['h-1', 'h-3', 'h-4', 'h-5']),
      );
    });
  });
});

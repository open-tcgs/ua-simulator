import { describe, test, expect, beforeEach } from 'vitest';
import { GameState } from '@core-types';
import { canAffordCost } from './canAffordCost';
import { createTestGameState, createTestCard } from '../../test/factories';

describe('canAffordCost query', () => {
  let G: GameState;
  const playerId = '0';
  const sourceCardId = 'source-card';

  beforeEach(() => {
    G = createTestGameState();
    G.playerField.apAvailable = 1;
    G.playerField.hand = [];
    G.playerField.sidelined = [];
    G.playerField.frontLine = [];
    G.playerField.energyLine = [];
  });

  test('should return true if no cost is provided', () => {
    // This is handled by payCost, but canAffordCost takes NonNullable<cost> in its type signature theoretically,
    // but let's check the implementation. Actually payCost checks for !cost first.
  });

  test('ap cost', () => {
    const cost = { ap: 1 };
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
    G.playerField.apAvailable = 0;
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);
  });

  test('resting cost', () => {
    const cost = { resting: true };
    const sourceCard = createTestCard({ gameCardId: sourceCardId, restForDuration: 0 });
    G.playerField.frontLine = [sourceCard];
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);

    sourceCard.restForDuration = 1;
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);

    // Card not found
    expect(canAffordCost(G, cost, 'non-existent', playerId)).toBe(false);
  });

  test('sideline removal cost', () => {
    const cost = { removeFromSidelineToRemoval: true };
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);
    G.playerField.sidelined = [createTestCard()];
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
  });

  test('counted sideline removal cost requires and validates every selected card', () => {
    const cost = { removeFromSidelineToRemoval: { count: 2 } };
    G.playerField.sidelined = [
      createTestCard({ gameCardId: 's1' }),
      createTestCard({ gameCardId: 's2' }),
    ];

    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
    expect(canAffordCost(G, cost, sourceCardId, playerId, ['s1', 's2'])).toBe(true);
    expect(canAffordCost(G, cost, sourceCardId, playerId, ['s1'])).toBe(false);
    expect(canAffordCost(G, cost, sourceCardId, playerId, ['s1', 'missing'])).toBe(false);
  });

  test('sidelineTarget cost requires a matching allied field card', () => {
    const cost = { sidelineTarget: { restrictions: { affinity: 'Kurotsuchi Corpse Unit' } } };
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'match', affinities: 'Kurotsuchi Corpse Unit' }),
      createTestCard({ gameCardId: 'other', affinities: 'Thirteen Court Guard Squads' }),
    ];

    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
    expect(canAffordCost(G, cost, sourceCardId, playerId, 'match')).toBe(true);
    expect(canAffordCost(G, cost, sourceCardId, playerId, 'other')).toBe(false);
  });

  test('hand requirement cost (placeFromHandToSideline)', () => {
    const cost = { placeFromHandToSideline: true };
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);
    G.playerField.hand = [createTestCard()];
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
  });

  test('hand requirement cost (discardRestrictions)', () => {
    const cost = { discardRestrictions: { name: 'Target' } };
    G.playerField.hand = [createTestCard({ name: 'Other' })];
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);
    G.playerField.hand.push(createTestCard({ name: 'Target' }));
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
  });

  test('hand requirement cost with selectedCardId', () => {
    const cost = { placeFromHandToSideline: true };
    const cardInHand = createTestCard({ gameCardId: 'target-id' });
    G.playerField.hand = [cardInHand];

    expect(canAffordCost(G, cost, sourceCardId, playerId, 'target-id')).toBe(true);
    expect(canAffordCost(G, cost, sourceCardId, playerId, 'wrong-id')).toBe(false);
  });

  test('returnToHand cost', () => {
    const cost = { returnToHand: { restrictions: { name: 'BounceMe' } } };
    const target = createTestCard({ gameCardId: 't1', name: 'BounceMe' });
    G.playerField.frontLine = [target];

    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);

    target.name = 'DontBounceMe';
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);
  });

  test('returnToHand cost with fallbackSelf', () => {
    const cost = { returnToHand: { restrictions: { name: 'BounceMe' }, fallbackSelf: true } };
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
  });

  test('returnToHand cost with selectedCardId', () => {
    const cost = { returnToHand: { restrictions: {} } };
    const target = createTestCard({ gameCardId: 't1' });
    G.playerField.energyLine = [target];

    expect(canAffordCost(G, cost, sourceCardId, playerId, 't1')).toBe(true);
    expect(canAffordCost(G, cost, sourceCardId, playerId, 'wrong-id')).toBe(false);
  });

  test('detachFromUnder cost', () => {
    const cost = {
      detachFromUnder: {
        restrictions: { name: 'DetachMe' },
        count: 1,
        destinationZone: 'removal' as const,
      },
    };
    const sourceCard = createTestCard({
      gameCardId: sourceCardId,
      cardsUnder: [{ ...createTestCard({ name: 'DetachMe' }), visibility: 'public' }],
    });
    G.playerField.frontLine = [sourceCard];

    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);

    sourceCard.cardsUnder = [];
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);
  });

  test('detachFromUnder cost with multiple count', () => {
    const cost = {
      detachFromUnder: { restrictions: {}, count: 2, destinationZone: 'removal' as const },
    };
    const sourceCard = createTestCard({
      gameCardId: sourceCardId,
      cardsUnder: [
        { ...createTestCard(), visibility: 'public' },
        { ...createTestCard(), visibility: 'public' },
      ],
    });
    G.playerField.frontLine = [sourceCard];

    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);

    sourceCard.cardsUnder!.pop();
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);
  });

  test('detachFromUnder cost with selectedCardId', () => {
    const cost = {
      detachFromUnder: { restrictions: {}, count: 1, destinationZone: 'removal' as const },
    };
    const sourceCard = createTestCard({
      gameCardId: sourceCardId,
      cardsUnder: [{ ...createTestCard({ gameCardId: 'u1' }), visibility: 'public' }],
    });
    G.playerField.frontLine = [sourceCard];

    expect(canAffordCost(G, cost, sourceCardId, playerId, 'u1')).toBe(true);
    expect(canAffordCost(G, cost, sourceCardId, playerId, 'wrong-id')).toBe(false);
  });

  test('detachFromUnder cost with scope field and array selection', () => {
    const cost = {
      detachFromUnder: {
        restrictions: { visibility: 'private' as const },
        count: 2,
        destinationZone: 'sidelined' as const,
        scope: 'field' as const,
      },
    };
    const sourceCard = createTestCard({
      gameCardId: sourceCardId,
      cardsUnder: [{ ...createTestCard({ gameCardId: 'u-self' }), visibility: 'private' }],
    });
    const allyCard = createTestCard({
      gameCardId: 'ally-card',
      cardsUnder: [{ ...createTestCard({ gameCardId: 'u-ally' }), visibility: 'private' }],
    });
    G.playerField.frontLine = [sourceCard];
    G.playerField.energyLine = [allyCard];

    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
    expect(canAffordCost(G, cost, sourceCardId, playerId, ['u-self', 'u-ally'])).toBe(true);
    expect(canAffordCost(G, cost, sourceCardId, playerId, ['u-self', 'u-self'])).toBe(false);
    expect(canAffordCost(G, cost, sourceCardId, playerId, ['u-self'])).toBe(false);
  });

  test('detachFromUnder ignores ability-targeting protection on under-cards', () => {
    const cost = {
      detachFromUnder: {
        restrictions: { visibility: 'private' as const },
        count: 1,
        destinationZone: 'sidelined' as const,
        scope: 'field' as const,
      },
    };
    const protectedUnder = {
      ...createTestCard({
        gameCardId: 'protected-under',
        name: 'ProtectedUnder',
      }),
      visibility: 'private' as const,
    };
    const sourceCard = createTestCard({
      gameCardId: sourceCardId,
      cardsUnder: [protectedUnder],
    });
    G.playerField.frontLine = [sourceCard];
    G.fieldEffects = [
      {
        type: 'targetingProtection',
        targetRestrictions: { name: 'ProtectedUnder' },
        protection: [{ actions: ['choose'], sourceOwner: 'any' }],
        sourceCardId: 'protector',
        playerId,
        duration: 'turn',
      },
    ];

    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
    expect(canAffordCost(G, cost, sourceCardId, playerId, ['protected-under'])).toBe(true);
  });

  test('restTarget cost', () => {
    const cost = { restTarget: { restrictions: { name: 'RestMe' } } };
    const target = createTestCard({ gameCardId: 't1', name: 'RestMe', restForDuration: 0 });
    G.playerField.frontLine = [target];

    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);

    target.restForDuration = 1; // Already resting
    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);
  });

  test('restTarget cost avoids source card', () => {
    const cost = { restTarget: { restrictions: {} } };
    const sourceCard = createTestCard({ gameCardId: sourceCardId, restForDuration: 0 });
    G.playerField.frontLine = [sourceCard];

    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);
  });

  test('restTarget cost with selectedCardId', () => {
    const cost = { restTarget: { restrictions: {} } };
    const target = createTestCard({ gameCardId: 't1', restForDuration: 0 });
    G.playerField.energyLine = [target];

    expect(canAffordCost(G, cost, sourceCardId, playerId, 't1')).toBe(true);
    expect(canAffordCost(G, cost, sourceCardId, playerId, 'wrong-id')).toBe(false);
  });

  test('multiple cost components (all pass)', () => {
    const cost = { ap: 1, resting: true };
    const sourceCard = createTestCard({ gameCardId: sourceCardId, restForDuration: 0 });
    G.playerField.frontLine = [sourceCard];
    G.playerField.apAvailable = 1;

    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
  });

  test('multiple cost components (one fails)', () => {
    const cost = { ap: 1, resting: true };
    const sourceCard = createTestCard({ gameCardId: sourceCardId, restForDuration: 1 }); // resting
    G.playerField.frontLine = [sourceCard];
    G.playerField.apAvailable = 1;

    expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);
  });

  test('detachFromUnder with missing source card', () => {
    const cost = {
      detachFromUnder: { restrictions: {}, count: 1, destinationZone: 'removal' as const },
    };
    expect(canAffordCost(G, cost, 'non-existent', playerId)).toBe(false);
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

    test('partial discount - 3 unique Shopkeeper cards reduces cost from 6 to 3', () => {
      const cost = makeCost();
      G.playerField.frontLine = [
        createTestCard({ gameCardId: 'sak-1', name: 'Alpha', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-2', name: 'Agent B', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-3', name: 'Gamma', affinities: "Shopkeeper's" }),
      ];
      G.playerField.hand = [
        createTestCard({ gameCardId: 'h-1' }),
        createTestCard({ gameCardId: 'h-2' }),
        createTestCard({ gameCardId: 'h-3' }),
      ];
      expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);

      // Only 2 hand cards is not enough for cost of 3
      G.playerField.hand = [
        createTestCard({ gameCardId: 'h-1' }),
        createTestCard({ gameCardId: 'h-2' }),
      ];
      expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);
    });

    test('full discount to zero - 6 unique Shopkeeper cards reduces cost to 0', () => {
      const cost = makeCost();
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
      G.playerField.hand = [];
      expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
    });

    test('over-discount clamps to zero - 7 unique Shopkeeper cards still cost 0', () => {
      const cost = makeCost();
      G.playerField.frontLine = [
        createTestCard({ gameCardId: 'sak-1', name: 'A', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-2', name: 'B', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-3', name: 'C', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-4', name: 'D', affinities: "Shopkeeper's" }),
      ];
      G.playerField.energyLine = [
        createTestCard({ gameCardId: 'sak-5', name: 'E', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-6', name: 'F', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-7', name: 'G', affinities: "Shopkeeper's" }),
      ];
      G.playerField.hand = [];
      expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
    });

    test('no matching cards - full cost of 6 required', () => {
      const cost = makeCost();
      G.playerField.frontLine = [];
      G.playerField.energyLine = [];
      G.playerField.hand = [
        createTestCard({ gameCardId: 'h-1' }),
        createTestCard({ gameCardId: 'h-2' }),
        createTestCard({ gameCardId: 'h-3' }),
        createTestCard({ gameCardId: 'h-4' }),
        createTestCard({ gameCardId: 'h-5' }),
      ];
      expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);

      G.playerField.hand.push(createTestCard({ gameCardId: 'h-6' }));
      expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
    });

    test('requires exactly the distinct selected hand cards for a multi-card sideline cost', () => {
      const cost = { placeFromHandToSideline: true, sidelineCount: 2 };
      G.playerField.hand = [
        createTestCard({ gameCardId: 'target-1' }),
        createTestCard({ gameCardId: 'target-2' }),
        createTestCard({ gameCardId: 'target-3' }),
      ];

      expect(canAffordCost(G, cost, sourceCardId, playerId, 'target-1')).toBe(false);
      expect(canAffordCost(G, cost, sourceCardId, playerId, ['target-1'])).toBe(false);
      expect(canAffordCost(G, cost, sourceCardId, playerId, ['target-1', 'target-1'])).toBe(false);
      expect(canAffordCost(G, cost, sourceCardId, playerId, ['target-1', 'target-2'])).toBe(true);
      expect(
        canAffordCost(G, cost, sourceCardId, playerId, ['target-1', 'target-2', 'target-3']),
      ).toBe(false);
    });

    test('distinct counting - duplicate names count as one', () => {
      const cost = {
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
      };
      G.playerField.frontLine = [
        createTestCard({ gameCardId: 'sak-1', name: 'Alpha', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-2', name: 'Alpha', affinities: "Shopkeeper's" }),
        createTestCard({ gameCardId: 'sak-3', name: 'Agent B', affinities: "Shopkeeper's" }),
      ];
      G.playerField.hand = [
        createTestCard({ gameCardId: 'h-1' }),
        createTestCard({ gameCardId: 'h-2' }),
        createTestCard({ gameCardId: 'h-3' }),
      ];
      expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(false);

      G.playerField.hand.push(createTestCard({ gameCardId: 'h-4' }));
      expect(canAffordCost(G, cost, sourceCardId, playerId)).toBe(true);
    });
  });
});

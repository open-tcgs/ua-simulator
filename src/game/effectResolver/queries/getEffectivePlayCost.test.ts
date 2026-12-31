import { describe, it, expect } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { getEffectivePlayCost } from './getEffectivePlayCost';
import { getPlayStateOverride } from './matchesPlayCostReduction';

describe('getEffectivePlayCost query', () => {
  it('should return base costs when no reductions exist', () => {
    const G = createTestGameState();
    const card = createTestCard({ apCost: 2, requiredEnergy: 4 });
    const res = getEffectivePlayCost(G, card, '0');
    expect(res).toEqual({ apCost: 2, energyCost: 4 });
  });

  it('should apply AP reductions when restrictions match', () => {
    const G = createTestGameState();
    const card = createTestCard({ apCost: 2, requiredEnergy: 4, color: 'yellow' });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { color: ['yellow'] },
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
    ];
    const res = getEffectivePlayCost(G, card, '0');
    expect(res.apCost).toBe(1);
    expect(res.energyCost).toBe(4);
  });

  it('matches the paired next-play active override with the same pricing predicate', () => {
    const G = createTestGameState();
    const red = createTestCard({ gameCardId: 'red', name: 'Red', color: 'blue', apCost: 1 });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { name: 'Red', color: ['blue'], zones: ['hand'] },
        untilNextPlayOf: { name: 'Red', color: ['blue'], zones: ['hand'] },
        playStateOverride: 'active',
        sourceCardId: 'source',
        playerId: '0',
        duration: 'turn',
      },
    ];
    expect(getEffectivePlayCost(G, red, '0', 'hand').apCost).toBe(0);
    expect(getPlayStateOverride(G, red, '0', 'hand')).toBe('active');
    expect(getPlayStateOverride(G, createTestCard({ ...red, color: 'red' }), '0', 'hand')).toBeUndefined();
  });

  it('requires paired source and next-play zones to agree for every play path', () => {
    const zones = ['hand', 'deck', 'sidelined'] as const;
    for (const sourceZone of zones) {
      const G = createTestGameState();
      const red = createTestCard({
        gameCardId: `red-${sourceZone}`,
        name: 'Red',
        color: 'blue',
        apCost: 1,
      });
      const otherZone = sourceZone === 'hand' ? 'sidelined' : 'hand';
      G.fieldEffects = [
        {
          type: 'playCostReduction',
          reduction: { ap: 1 },
          restrictions: { name: 'Red', zones: [sourceZone] },
          untilNextPlayOf: { name: 'Red', zones: [otherZone] },
          playStateOverride: 'active',
          sourceCardId: 'source',
          playerId: '0',
          duration: 'turn',
        },
      ];

      expect(getEffectivePlayCost(G, red, '0', sourceZone).apCost).toBe(1);
      expect(getPlayStateOverride(G, red, '0', sourceZone)).toBeUndefined();
    }
  });

  it('does not cross-match zones from different paired anyOf branches', () => {
    const G = createTestGameState();
    const red = createTestCard({ gameCardId: 'red', name: 'Red', color: 'blue', apCost: 1 });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: {
          anyOf: [
            { name: 'Red', zones: ['hand'] },
            { name: 'Blue', zones: ['sidelined'] },
          ],
        },
        untilNextPlayOf: {
          anyOf: [
            { name: 'Red', zones: ['sidelined'] },
            { name: 'Blue', zones: ['hand'] },
          ],
        },
        playStateOverride: 'active',
        sourceCardId: 'source',
        playerId: '0',
        duration: 'turn',
      },
    ];

    expect(getEffectivePlayCost(G, red, '0', 'hand').apCost).toBe(1);
    expect(getPlayStateOverride(G, red, '0', 'hand')).toBeUndefined();
  });

  it('applies a self passive reduction only in its declared Raid scope', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'raid-only-reduction',
      apCost: 1,
      abilities: [
        {
          id: 'raid-only-reduction-passive',
          timing: 'continuous',
          passive: true,
          conditions: [{ type: 'zoneCheck', value: 'hand' }],
          actions: [
            { type: 'reducePlayCost', target: 'self', reduction: { ap: 1 }, appliesTo: ['raid'] },
          ],
        },
      ],
    });
    G.playerField.hand = [card];

    expect(getEffectivePlayCost(G, card, '0', 'hand').apCost).toBe(1);
    expect(getEffectivePlayCost(G, card, '0', 'hand', 'raid').apCost).toBe(0);
  });

  it('should apply field-effect reductions only to their controller', () => {
    const G = createTestGameState();
    const card = createTestCard({ apCost: 2, requiredEnergy: 4 });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: {},
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
    ];

    expect(getEffectivePlayCost(G, card, '0', 'hand').apCost).toBe(1);
    expect(getEffectivePlayCost(G, card, '1', 'hand').apCost).toBe(2);
  });

  it('should enforce source-zone restrictions', () => {
    const G = createTestGameState();
    const card = createTestCard({ apCost: 2, requiredEnergy: 5 });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { zones: ['hand'] },
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
    ];

    expect(getEffectivePlayCost(G, card, '0', 'hand').apCost).toBe(1);
    expect(getEffectivePlayCost(G, card, '0', 'sidelined').apCost).toBe(2);
  });

  it('should use base required energy when matching baseRequiredEnergyMin play-cost restrictions', () => {
    const G = createTestGameState();
    const card = createTestCard({ apCost: 2, requiredEnergy: 5 });
    G.fieldEffects = [
      {
        type: 'modifyRequiredEnergy',
        value: 1,
        targetRestrictions: {},
        sourceCardId: 'energy-source',
        playerId: '0',
        duration: 'turn',
      },
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { baseRequiredEnergyMin: 5, zones: ['hand'] },
        sourceCardId: 'cost-source',
        playerId: '0',
        duration: 'turn',
      },
    ];

    expect(getEffectivePlayCost(G, card, '0', 'hand')).toEqual({
      apCost: 1,
      energyCost: 4,
    });
  });

  it('should use effective required energy when matching energyMin play-cost restrictions', () => {
    const G = createTestGameState();
    const card = createTestCard({ apCost: 2, requiredEnergy: 5 });
    G.fieldEffects = [
      {
        type: 'modifyRequiredEnergy',
        value: 1,
        targetRestrictions: {},
        sourceCardId: 'energy-source',
        playerId: '0',
        duration: 'turn',
      },
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { energyMin: 5, zones: ['hand'] },
        sourceCardId: 'cost-source',
        playerId: '0',
        duration: 'turn',
      },
    ];

    expect(getEffectivePlayCost(G, card, '0', 'hand')).toEqual({
      apCost: 2,
      energyCost: 4,
    });
  });

  it('should apply Energy reductions when restrictions match', () => {
    const G = createTestGameState();
    const card = createTestCard({ apCost: 2, requiredEnergy: 4, type: 'character' });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { energy: 2 },
        restrictions: { type: 'character' },
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
    ];
    const res = getEffectivePlayCost(G, card, '0');
    expect(res.apCost).toBe(2);
    expect(res.energyCost).toBe(2);
  });

  it('applies a Raid-only reduction to Raid costs but not normal play costs', () => {
    const G = createTestGameState();
    const card = createTestCard({ apCost: 1, requiredEnergy: 7, name: 'SampleFG SampleFH' });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { energy: 1 },
        restrictions: { name: 'SampleFG SampleFH' },
        sourceCardId: 'source',
        playerId: '0',
        duration: 'turn',
        useLimit: 1,
        appliesTo: ['raid'],
      },
    ];

    expect(getEffectivePlayCost(G, card, '0', 'hand', 'play').energyCost).toBe(7);
    expect(getEffectivePlayCost(G, card, '0', 'hand', 'raid').energyCost).toBe(6);
  });

  it('should accumulate multiple matching reductions', () => {
    const G = createTestGameState();
    const card = createTestCard({ apCost: 2, requiredEnergy: 4 });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: {},
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: {},
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
      {
        type: 'playCostReduction',
        reduction: { energy: 1 },
        restrictions: {},
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
    ];
    const res = getEffectivePlayCost(G, card, '0');
    expect(res.apCost).toBe(0);
    expect(res.energyCost).toBe(3);
  });

  it('should NOT apply reductions when restrictions do NOT match', () => {
    const G = createTestGameState();
    const card = createTestCard({ apCost: 2, requiredEnergy: 4, color: 'blue' });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 2 },
        restrictions: { color: ['yellow'] },
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
    ];
    const res = getEffectivePlayCost(G, card, '0');
    expect(res.apCost).toBe(2);
  });

  it('should should not go below 0', () => {
    const G = createTestGameState();
    const card = createTestCard({ apCost: 1, requiredEnergy: 1 });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 5, energy: 5 },
        restrictions: {},
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
    ];
    const res = getEffectivePlayCost(G, card, '0');
    expect(res.apCost).toBe(0);
    expect(res.energyCost).toBe(0);
  });

  it('should use opponent-turn passive reductions when the turn player differs from the card owner', () => {
    const G = createTestGameState({
      activeResolution: { playerId: '1', turnPlayerId: '1' },
    });
    const auraCard = createTestCard({
      gameCardId: 'aura-1',
      abilities: [
        {
          id: 'opp-turn-reduce',
          timing: 'duringOpponentsTurn',
          passive: true,
          actions: [
            {
              type: 'reduceRequiredEnergy',
              amount: 1,
              restrictions: { energyMin: 6 },
            },
          ],
        },
      ],
    });
    const card = createTestCard({
      gameCardId: 'target-1',
      requiredEnergy: 6,
    });

    G.playerField.frontLine = [auraCard];
    G.playerField.hand = [card];

    const res = getEffectivePlayCost(G, card, '0');
    expect(res.energyCost).toBe(5);
  });

  it('should apply self passive AP reduction while the card is in hand', () => {
    const G = createTestGameState();
    const fixtureCA = createTestCard({ gameCardId: 'fixtureCA', name: 'SampleCM SampleCN' });
    const eventCard = createTestCard({
      gameCardId: 'reaper',
      name: "RGS's Reaper",
      type: 'event',
      apCost: 2,
      requiredEnergy: 5,
      abilities: [
        {
          id: 'reaper-hand-ap-reduction',
          timing: 'continuous',
          passive: true,
          conditions: [
            { type: 'zoneCheck', value: 'hand' },
            { type: 'cardExists', targetField: 'self', restrictions: { name: 'SampleCM SampleCN' } },
          ],
          actions: [{ type: 'reducePlayCost', target: 'self', reduction: { ap: 1 } }],
        },
      ],
    });

    G.playerField.frontLine = [fixtureCA];
    G.playerField.hand = [eventCard];

    const res = getEffectivePlayCost(G, eventCard, '0');
    expect(res.apCost).toBe(1);
    expect(res.energyCost).toBe(5);
  });

  it('should not apply self passive AP reduction when its condition is not met', () => {
    const G = createTestGameState();
    const eventCard = createTestCard({
      gameCardId: 'reaper',
      type: 'event',
      apCost: 2,
      requiredEnergy: 5,
      abilities: [
        {
          id: 'reaper-hand-ap-reduction',
          timing: 'continuous',
          passive: true,
          conditions: [
            { type: 'zoneCheck', value: 'hand' },
            { type: 'cardExists', targetField: 'self', restrictions: { name: 'SampleCM SampleCN' } },
          ],
          actions: [{ type: 'reducePlayCost', target: 'self', reduction: { ap: 1 } }],
        },
      ],
    });

    G.playerField.hand = [eventCard];

    const res = getEffectivePlayCost(G, eventCard, '0');
    expect(res.apCost).toBe(2);
  });

  it('should apply self passive AP reduction only while the card is in hand', () => {
    const G = createTestGameState();
    const fixtureCA = createTestCard({ gameCardId: 'fixtureCA', name: 'SampleCM SampleCN' });
    const eventCard = createTestCard({
      gameCardId: 'reaper',
      type: 'event',
      apCost: 2,
      abilities: [
        {
          id: 'reaper-hand-ap-reduction',
          timing: 'continuous',
          passive: true,
          conditions: [
            { type: 'zoneCheck', value: 'hand' },
            { type: 'cardExists', targetField: 'self', restrictions: { name: 'SampleCM SampleCN' } },
          ],
          actions: [{ type: 'reducePlayCost', target: 'self', reduction: { ap: 1 } }],
        },
      ],
    });

    G.playerField.frontLine = [fixtureCA];
    G.playerField.sidelined = [eventCard];

    const res = getEffectivePlayCost(G, eventCard, '0');
    expect(res.apCost).toBe(2);
  });

  it('should stack self passive and field-effect AP reductions and clamp at zero', () => {
    const G = createTestGameState();
    const fixtureCA = createTestCard({ gameCardId: 'fixtureCA', name: 'SampleCM SampleCN' });
    const eventCard = createTestCard({
      gameCardId: 'reaper',
      type: 'event',
      apCost: 2,
      abilities: [
        {
          id: 'reaper-hand-ap-reduction',
          timing: 'continuous',
          passive: true,
          conditions: [
            { type: 'zoneCheck', value: 'hand' },
            { type: 'cardExists', targetField: 'self', restrictions: { name: 'SampleCM SampleCN' } },
          ],
          actions: [{ type: 'reducePlayCost', target: 'self', reduction: { ap: 1 } }],
        },
      ],
    });

    G.playerField.frontLine = [fixtureCA];
    G.playerField.hand = [eventCard];
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 2 },
        restrictions: {},
        sourceCardId: 'field-effect-source',
        playerId: '0',
        duration: 'turn',
      },
    ];

    const res = getEffectivePlayCost(G, eventCard, '0');
    expect(res.apCost).toBe(0);
  });
});

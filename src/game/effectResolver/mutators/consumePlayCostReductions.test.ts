import { describe, it, expect } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { consumePlayCostReductions } from './consumePlayCostReductions';

describe('consumePlayCostReductions mutator', () => {
  it('should remove matching reductions', () => {
    const G = createTestGameState();
    const card = createTestCard({ color: 'yellow' });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { color: ['yellow'] },
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { color: ['blue'] },
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
    ];

    consumePlayCostReductions(G, card, '0', 'hand');

    expect(G.fieldEffects).toHaveLength(1);
    const effect = G.fieldEffects[0];
    if (effect.type === 'playCostReduction') {
      expect(effect.restrictions.color).toEqual(['blue']);
    }
  });

  it('should remove ALL matching reductions (sequential consumption)', () => {
    // Note: The requirement is usually "the next card", which might mean one reduction.
    // If multiple reductions match, my implementation removes all of them.
    const G = createTestGameState();
    const card = createTestCard({ color: 'yellow' });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { color: ['yellow'] },
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
      {
        type: 'playCostReduction',
        reduction: { energy: 1 },
        restrictions: { color: ['yellow'] },
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
    ];

    consumePlayCostReductions(G, card, '0', 'hand');

    expect(G.fieldEffects).toHaveLength(0);
  });

  it('should do nothing if no reductions match', () => {
    const G = createTestGameState();
    const card = createTestCard({ color: 'green' });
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

    consumePlayCostReductions(G, card, '0', 'hand');

    expect(G.fieldEffects).toHaveLength(1);
  });

  it('should respect untilNextPlayOf for consumption', () => {
    const G = createTestGameState();
    const yellowCard = createTestCard({ gameCardId: 'y1', color: 'yellow' });
    const blueCard = createTestCard({ gameCardId: 'b1', color: 'blue' });

    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { color: ['yellow'] },
        untilNextPlayOf: { color: ['yellow'] },
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
    ];

    // 1. Play blue card - should NOT consume
    consumePlayCostReductions(G, blueCard, '0', 'hand');
    expect(G.fieldEffects).toHaveLength(1);

    // 2. Play yellow card - SHOULD consume
    consumePlayCostReductions(G, yellowCard, '0', 'hand');
    expect(G.fieldEffects).toHaveLength(0);
  });

  it('consumes a matching active override even when the source is the played card', () => {
    const G = createTestGameState();
    const red = createTestCard({ gameCardId: 'red', name: 'Red', color: 'blue' });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { name: 'Red', color: ['blue'], zones: ['hand'] },
        untilNextPlayOf: { name: 'Red', color: ['blue'], zones: ['hand'] },
        playStateOverride: 'active',
        sourceCardId: 'red',
        playerId: '0',
        duration: 'turn',
      },
    ];
    consumePlayCostReductions(G, red, '0', 'hand');
    expect(G.fieldEffects).toHaveLength(0);
  });

  it('should fallback to restrictions if untilNextPlayOf is missing', () => {
    const G = createTestGameState();
    const yellowCard = createTestCard({ color: 'yellow' });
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

    consumePlayCostReductions(G, yellowCard, '0', 'hand');
    expect(G.fieldEffects).toHaveLength(0);
  });

  it('should not consume a reduction created by the card currently being played', () => {
    const G = createTestGameState();
    const northFortCard = createTestCard({ gameCardId: 'fort-northFort', affinities: 'NorthFort' });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { affinity: 'NorthFort', zones: ['hand'] },
        untilNextPlayOf: { affinity: 'NorthFort', zones: ['hand'] },
        sourceCardId: 'fort-northFort',
        playerId: '0',
        duration: 'turn',
      },
    ];

    consumePlayCostReductions(G, northFortCard, '0', 'hand');

    expect(G.fieldEffects).toHaveLength(1);
  });

  it('should not consume another player controller reduction', () => {
    const G = createTestGameState();
    const card = createTestCard({ color: 'yellow' });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { color: ['yellow'] },
        untilNextPlayOf: { color: ['yellow'] },
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
    ];

    consumePlayCostReductions(G, card, '1', 'hand');
    expect(G.fieldEffects).toHaveLength(1);

    consumePlayCostReductions(G, card, '0', 'hand');
    expect(G.fieldEffects).toHaveLength(0);
  });

  it('should enforce untilNextPlayOf source zones before consuming', () => {
    const G = createTestGameState();
    const card = createTestCard({ color: 'yellow' });
    G.fieldEffects = [
      {
        type: 'playCostReduction',
        reduction: { ap: 1 },
        restrictions: { color: ['yellow'], zones: ['hand'] },
        untilNextPlayOf: { color: ['yellow'], zones: ['hand'] },
        sourceCardId: 's1',
        playerId: '0',
        duration: 'turn',
      },
    ];

    consumePlayCostReductions(G, card, '0', 'sidelined');
    expect(G.fieldEffects).toHaveLength(1);

    consumePlayCostReductions(G, card, '0', 'hand');
    expect(G.fieldEffects).toHaveLength(0);
  });

  it('does not consume a paired effect when its two source zones disagree', () => {
    const zones = ['hand', 'deck', 'sidelined'] as const;
    for (const sourceZone of zones) {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: `red-${sourceZone}`, name: 'Red', color: 'blue' });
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

      consumePlayCostReductions(G, card, '0', sourceZone);
      expect(G.fieldEffects).toHaveLength(1);
    }
  });

  it('does not consume paired anyOf branches by crossing their zones', () => {
    const G = createTestGameState();
    const red = createTestCard({ gameCardId: 'red', name: 'Red', color: 'blue' });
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

    consumePlayCostReductions(G, red, '0', 'hand');
    expect(G.fieldEffects).toHaveLength(1);
  });

  describe('useLimit', () => {
    it('should decrement useLimit and keep effect if > 0', () => {
      const G = createTestGameState();
      const card = createTestCard({ color: 'yellow' });
      G.fieldEffects = [
        {
          type: 'playCostReduction',
          reduction: { ap: 1 },
          restrictions: { color: ['yellow'] },
          sourceCardId: 's1',
          playerId: '0',
          duration: 'turn',
          useLimit: 2,
        },
      ];

      consumePlayCostReductions(G, card, '0', 'hand');
      expect(G.fieldEffects).toHaveLength(1);
      const effect = G.fieldEffects[0];
      if (effect.type === 'playCostReduction') {
        expect(effect.useLimit).toBe(1);
      }
    });

    it('should remove effect when useLimit reaches 0', () => {
      const G = createTestGameState();
      const card = createTestCard({ color: 'yellow' });
      G.fieldEffects = [
        {
          type: 'playCostReduction',
          reduction: { ap: 1 },
          restrictions: { color: ['yellow'] },
          sourceCardId: 's1',
          playerId: '0',
          duration: 'turn',
          useLimit: 1,
        },
      ];

      consumePlayCostReductions(G, card, '0', 'hand');
      expect(G.fieldEffects).toHaveLength(0);
    });

    it('should NOT decrement useLimit if card does not match', () => {
      const G = createTestGameState();
      const blueCard = createTestCard({ color: 'blue' });
      G.fieldEffects = [
        {
          type: 'playCostReduction',
          reduction: { ap: 1 },
          restrictions: { color: ['yellow'] },
          sourceCardId: 's1',
          playerId: '0',
          duration: 'turn',
          useLimit: 2,
        },
      ];

      consumePlayCostReductions(G, blueCard, '0', 'hand');
      expect(G.fieldEffects).toHaveLength(1);
      const effect = G.fieldEffects[0];
      if (effect.type === 'playCostReduction') {
        expect(effect.useLimit).toBe(2);
      }
    });
  });

  it('does not consume a Raid-only reduction for a normal play, then consumes it for Raid', () => {
    const G = createTestGameState();
    const card = createTestCard({ name: 'SampleFG SampleFH' });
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

    consumePlayCostReductions(G, card, '0', 'hand', 'play');
    expect(G.fieldEffects).toHaveLength(1);

    consumePlayCostReductions(G, card, '0', 'hand', 'raid');
    expect(G.fieldEffects).toHaveLength(0);
  });
});

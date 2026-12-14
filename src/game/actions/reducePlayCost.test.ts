import { describe, it, expect } from 'vitest';
import { ReducePlayCostAction } from '@core-types';
import { createTestCard, createTestGameState } from '../test/factories';
import { reducePlayCostHandler } from './reducePlayCost';

describe('reducePlayCost action handler', () => {
  it('captures a grouped energy limit and keeps other restrictions', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [
      createTestCard({ type: 'event' }),
      createTestCard({ type: 'event' }),
      createTestCard({ type: 'event' }),
      createTestCard({ type: 'character' }),
    ];
    reducePlayCostHandler(
      G,
      {
        type: 'reducePlayCost',
        reduction: { ap: 1 },
        restrictions: { type: 'event', zones: ['hand'] },
        dynamicEnergyMax: {
          source: 'zoneAggregate',
          zone: 'sidelined',
          restrictions: { type: 'event' },
          baseValue: 1,
          perCount: 1,
          groupSize: 2,
        },
      },
      'source-id',
      '0',
      0,
    );
    G.playerField.sidelined.push(createTestCard({ type: 'event' }));

    expect(G.fieldEffects).toContainEqual(
      expect.objectContaining({
        type: 'playCostReduction',
        restrictions: { type: 'event', zones: ['hand'], energyMax: 2 },
      }),
    );
  });

  it('should add a reduction to fieldEffects for the resolving player', () => {
    const G = createTestGameState();
    const action: ReducePlayCostAction = {
      type: 'reducePlayCost',
      reduction: { ap: 1, energy: 1 },
      restrictions: { color: ['yellow'] },
    };

    reducePlayCostHandler(G, action, 'source-id', '1', 0);

    expect(G.fieldEffects).toHaveLength(1);
    const effect = G.fieldEffects[0];
    if (effect.type === 'playCostReduction') {
      expect(effect.reduction).toEqual({ ap: 1, energy: 1 });
      expect(effect.restrictions).toEqual({ color: ['yellow'] });
      expect(effect.sourceCardId).toBe('source-id');
      expect(effect.playerId).toBe('1');
    } else {
      throw new Error('Expected playCostReduction effect');
    }
  });

  it('should add to fieldEffects array', () => {
    const G = createTestGameState();
    G.fieldEffects = [];

    const action: ReducePlayCostAction = {
      type: 'reducePlayCost',
      reduction: { ap: 1 },
      restrictions: {},
    };

    reducePlayCostHandler(G, action, 'source-id', '0', 0);

    expect(G.fieldEffects).toHaveLength(1);
    const effect = G.fieldEffects[0];
    if (effect.type === 'playCostReduction') {
      expect(effect.reduction.ap).toBe(1);
    }
  });

  it('should pass through useLimit', () => {
    const G = createTestGameState();
    const action: ReducePlayCostAction = {
      type: 'reducePlayCost',
      reduction: { ap: 1 },
      restrictions: {},
      useLimit: 5,
    };

    reducePlayCostHandler(G, action, 'source-id', '0', 0);

    expect(G.fieldEffects).toHaveLength(1);
    const effect = G.fieldEffects[0];
    if (effect.type === 'playCostReduction') {
      expect(effect.useLimit).toBe(5);
    }
  });

  it('should preserve a Raid-only scope on the field effect', () => {
    const G = createTestGameState();
    const action: ReducePlayCostAction = {
      type: 'reducePlayCost',
      reduction: { energy: 1 },
      restrictions: {},
      appliesTo: ['raid'],
    };

    reducePlayCostHandler(G, action, 'source-id', '0', 0);

    expect(G.fieldEffects).toContainEqual(
      expect.objectContaining({
        type: 'playCostReduction',
        appliesTo: ['raid'],
      }),
    );
  });
});

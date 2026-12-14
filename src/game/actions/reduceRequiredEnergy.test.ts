import { describe, expect, it } from 'vitest';
import { ReduceRequiredEnergyAction } from '@core-types';
import { createTestCard, createTestField, createTestGameState } from '../test/factories';
import { reduceRequiredEnergyHandler } from './reduceRequiredEnergy';

describe('reduceRequiredEnergy action', () => {
  it('creates a turn field effect for matching card restrictions', () => {
    const G = createTestGameState();
    const action: ReduceRequiredEnergyAction = {
      type: 'reduceRequiredEnergy',
      target: 'all',
      amount: 1,
      duration: 'turn',
      restrictions: {
        affinity: 'Hanazono Family',
        type: 'character',
        zones: ['hand'],
      },
    };

    const result = reduceRequiredEnergyHandler(G, action, 'source-card', '0');

    expect(result).toBe(1);
    expect(G.fieldEffects).toEqual([
      {
        type: 'modifyRequiredEnergy',
        value: 1,
        targetRestrictions: action.restrictions,
        sourceCardId: 'source-card',
        playerId: '0',
        duration: 'turn',
      },
    ]);
  });

  it('resolves dynamic count reductions before creating the field effect', () => {
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [
          createTestCard({ gameCardId: 'pure-front', affinities: 'Pure Titan' }),
          createTestCard({ gameCardId: 'non-pure-front', affinities: 'Marleyan Warrior' }),
        ],
        energyLine: [createTestCard({ gameCardId: 'pure-energy', affinities: 'Pure Titan' })],
      }),
    });
    const action: ReduceRequiredEnergyAction = {
      type: 'reduceRequiredEnergy',
      target: 'self',
      dynamicCount: {
        source: 'zoneAggregate',
        zone: 'field',
        baseValue: 0,
        perCount: 1,
        restrictions: { affinity: 'Pure Titan' },
      },
    };

    const result = reduceRequiredEnergyHandler(G, action, 'source-card', '0');

    expect(result).toBe(1);
    expect(G.fieldEffects[0]).toMatchObject({
      type: 'modifyRequiredEnergy',
      value: 2,
      sourceCardId: 'source-card',
      playerId: '0',
    });
  });
});

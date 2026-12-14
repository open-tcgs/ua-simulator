import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { energyCheckHandler } from './energyCheck';

const threshold = { type: 'energyCheck', operator: '>=', value: 3 } as const;

describe('energyCheck', () => {
  it('keeps reading the aggregate cache when color is omitted', () => {
    const G = createTestGameState({
      playerField: createTestField({ energyAvailable: 4, energyLine: [] }),
    });
    expect(energyCheckHandler(G, threshold, 'source', '0')).toBe(true);
    expect(energyCheckHandler(G, { ...threshold, color: 'purple' }, 'source', '0')).toBe(false);
  });

  it('uses the actual owner of the requested field for colored generation and multipliers', () => {
    const G = createTestGameState({
      playerId: 'local',
      playerTwoId: 'remote',
      playerField: createTestField({
        energyLine: [createTestCard({ color: 'purple', energyGeneration: 3 })],
      }),
      playerTwoField: createTestField({
        energyLine: [
          createTestCard({ color: 'purple', energyGeneration: 1 }),
          createTestCard({ color: 'blue', energyGeneration: 2 }),
        ],
      }),
      fieldEffects: [
        {
          type: 'energyGenerationMultiplier',
          playerId: 'remote',
          sourceCardId: 'source',
          duration: 'turn',
          multiplier: 3,
        },
      ],
    });
    const onOpponent = { ...threshold, color: 'purple', targetField: 'opponent' } as const;
    expect(energyCheckHandler(G, { ...onOpponent, operator: '==' }, 'source', 'local')).toBe(true);
    expect(
      energyCheckHandler(G, { ...onOpponent, color: 'blue', value: 6 }, 'source', 'local'),
    ).toBe(true);
    expect(energyCheckHandler(G, { ...onOpponent, color: 'blue' }, 'source', 'remote')).toBe(false);
  });
});

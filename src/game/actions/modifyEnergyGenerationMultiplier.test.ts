import { describe, it, expect } from 'vitest';
import { modifyEnergyGenerationMultiplierHandler } from './modifyEnergyGenerationMultiplier';
import { createTestGameState } from '../test/factories';
import { updateEnergyAvailable } from '../effectResolver/mutators/updateEnergyAvailable';
import { createTestCard } from '../test/factories';

describe('modifyEnergyGenerationMultiplier handler', () => {
  it('pushes an energyGenerationMultiplier field effect to G.fieldEffects', () => {
    const G = createTestGameState();
    const result = modifyEnergyGenerationMultiplierHandler(
      G,
      { type: 'modifyEnergyGenerationMultiplier', multiplier: 2, duration: 'turn' },
      'source-card-1',
      '0',
    );

    expect(result).toBe(1);
    expect(G.fieldEffects).toHaveLength(1);
    expect(G.fieldEffects[0]).toEqual({
      type: 'energyGenerationMultiplier',
      multiplier: 2,
      duration: 'turn',
      playerId: '0',
      sourceCardId: 'source-card-1',
    });
  });

  it('supports various durations like untilStartOfNextTurn and permanent', () => {
    const G = createTestGameState();
    modifyEnergyGenerationMultiplierHandler(
      G,
      { type: 'modifyEnergyGenerationMultiplier', multiplier: 3, duration: 'untilStartOfNextTurn' },
      'source-card-2',
      '0',
    );

    expect(G.fieldEffects[0]).toMatchObject({
      multiplier: 3,
      duration: 'untilStartOfNextTurn',
      playerId: '0',
    });
  });

  it('stacks multiple multipliers and updates energy generation accordingly', () => {
    const G = createTestGameState();
    const card = createTestCard({ energyGeneration: 2 });
    G.playerField.energyLine = [card];

    updateEnergyAvailable(G, G.playerField, '0');
    expect(G.playerField.energyAvailable).toBe(2);

    modifyEnergyGenerationMultiplierHandler(
      G,
      { type: 'modifyEnergyGenerationMultiplier', multiplier: 2, duration: 'turn' },
      'source-card-1',
      '0',
    );
    updateEnergyAvailable(G, G.playerField, '0');
    expect(G.playerField.energyAvailable).toBe(4);

    modifyEnergyGenerationMultiplierHandler(
      G,
      { type: 'modifyEnergyGenerationMultiplier', multiplier: 2, duration: 'turn' },
      'source-card-2',
      '0',
    );
    updateEnergyAvailable(G, G.playerField, '0');
    expect(G.playerField.energyAvailable).toBe(8);
  });

  it('returns 0 for non-positive or missing multiplier', () => {
    const G = createTestGameState();
    const result = modifyEnergyGenerationMultiplierHandler(
      G,
      { type: 'modifyEnergyGenerationMultiplier', multiplier: 0 },
      'source-card',
      '0',
    );

    expect(result).toBe(0);
    expect(G.fieldEffects).toHaveLength(0);
  });
});

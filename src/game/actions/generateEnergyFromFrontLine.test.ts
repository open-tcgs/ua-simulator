import { describe, it, expect } from 'vitest';
import { generateEnergyFromFrontLineHandler } from './generateEnergyFromFrontLine';
import { calculateAvailableEnergy } from '../effectResolver/mutators/updateEnergyAvailable';
import { createTestGameState, createTestCard } from '../test/factories';

describe('generateEnergyFromFrontLine implementation', () => {
  it('should push a field effect with correct target restrictions and duration', () => {
    const G = createTestGameState();
    const cardId = 'test-card-id';
    const card = createTestCard({ gameCardId: cardId });
    G.playerField.frontLine = [card];

    const result = generateEnergyFromFrontLineHandler(
      G,
      { type: 'generateEnergyFromFrontLine', duration: 'untilStartOfNextTurn' },
      cardId,
      '0',
    );

    expect(result).toBe(1);
    expect(G.fieldEffects.length).toBe(1);
    expect(G.fieldEffects[0]).toEqual({
      type: 'frontLineEnergy',
      targetRestrictions: { cardId: [cardId] },
      sourceCardId: cardId,
      playerId: '0',
      duration: 'untilStartOfNextTurn',
    });
  });

  it.each([
    [['selected'], 1, 2],
    [[], 0, 0],
  ] as const)(
    'limits front-line energy to the confirmed selection %j',
    (chosenTargets, count, energy) => {
      const G = createTestGameState();
      G.playerField.frontLine = [
        createTestCard({ gameCardId: 'source', energyGeneration: 3 }),
        createTestCard({ gameCardId: 'selected', energyGeneration: 2 }),
        createTestCard({ gameCardId: 'other', energyGeneration: 1 }),
      ];

      const result = generateEnergyFromFrontLineHandler(
        G,
        {
          type: 'generateEnergyFromFrontLine',
          target: 'choice',
          chosenTargets: [...chosenTargets],
          restrictions: { zones: ['frontLine'], targetField: 'self', type: 'character' },
        },
        'source',
        '0',
      );

      expect(result).toBe(count);
      expect(G.fieldEffects).toHaveLength(count);
      expect(calculateAvailableEnergy(G, G.playerField, '0')).toBe(energy);
      expect(G.playerField.energyAvailable).toBe(energy);
    },
  );

  it('should default duration to turn if not specified', () => {
    const G = createTestGameState();
    const cardId = 'test-card-id';
    const card = createTestCard({ gameCardId: cardId });
    G.playerField.frontLine = [card];

    generateEnergyFromFrontLineHandler(G, { type: 'generateEnergyFromFrontLine' }, cardId, '0');

    expect(G.fieldEffects[0].duration).toBe('turn');
  });

  it('should return 0 if card is not found', () => {
    const G = createTestGameState();
    const result = generateEnergyFromFrontLineHandler(
      G,
      { type: 'generateEnergyFromFrontLine' },
      'missing-card',
      '0',
    );
    expect(result).toBe(0);
  });
});

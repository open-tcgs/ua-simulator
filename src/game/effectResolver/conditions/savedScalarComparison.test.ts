import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { savedScalarComparisonHandler } from './savedScalarComparison';

describe('savedScalarComparisonHandler', () => {
  it('matches the last moved card required energy against a saved scalar choice', () => {
    const revealedCard = createTestCard({
      gameCardId: 'revealed-card',
      requiredEnergy: 3,
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [revealedCard],
      },
      activeResolution: {
        playerId: '0',
        lastMovedCardId: 'revealed-card',
        savedScalarResults: {
          'selected-required-energy': 3,
        },
      },
    });

    expect(
      savedScalarComparisonHandler(
        G,
        { type: 'savedScalarComparison', resultKey: 'selected-required-energy', operator: '==' },
        'source-id',
        '0',
      ),
    ).toBe(true);
  });

  it('returns false when the saved value does not match', () => {
    const revealedCard = createTestCard({
      gameCardId: 'revealed-card',
      requiredEnergy: 2,
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [revealedCard],
      },
      activeResolution: {
        playerId: '0',
        lastMovedCardId: 'revealed-card',
        savedScalarResults: {
          'selected-required-energy': 3,
        },
      },
    });

    expect(
      savedScalarComparisonHandler(
        G,
        { type: 'savedScalarComparison', resultKey: 'selected-required-energy', operator: '==' },
        'source-id',
        '0',
      ),
    ).toBe(false);
  });
});

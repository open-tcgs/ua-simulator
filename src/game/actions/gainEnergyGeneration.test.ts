import { describe, it, expect } from 'vitest';
import { GainEnergyGenerationAction } from '@core-types';
import { gainEnergyGenerationHandler } from './gainEnergyGeneration';
import { createTestGameState, createTestCard } from '../test/factories';
import { getEffectiveEnergyGeneration } from '../effectResolver/queries/getEffectiveEnergyGeneration';

describe('gainEnergyGeneration implementation', () => {
  it('resolves a turn modifier without writing the temporary scalar', () => {
    const G = createTestGameState();
    const cardId = 'test-card';
    const card = createTestCard({ gameCardId: cardId, tempEnergyGeneration: 0 });
    G.playerField.frontLine = [card];

    const action: GainEnergyGenerationAction = {
      type: 'gainEnergyGeneration',
      amount: 1,
      duration: 'turn',
    };
    gainEnergyGenerationHandler(G, action, cardId, '0');

    expect(card.tempEnergyGeneration).toBe(0);
    expect(G.fieldEffects).toMatchObject([
      { type: 'resolvedCardAttribute', attribute: 'energyGeneration', amount: 1, duration: 'turn' },
    ]);
  });

  it('resolves permanent generation without changing printed generation', () => {
    const G = createTestGameState();
    const cardId = 'test-card';
    const card = createTestCard({ gameCardId: cardId, energyGeneration: 1 });
    G.playerField.frontLine = [card];

    const action: GainEnergyGenerationAction = {
      type: 'gainEnergyGeneration',
      amount: 1,
      duration: 'permanent',
    };
    gainEnergyGenerationHandler(G, action, cardId, '0');

    expect(card.energyGeneration).toBe(1);
    expect(getEffectiveEnergyGeneration(G, card, '0')).toBe(2);
    expect(G.fieldEffects).toMatchObject([
      {
        type: 'resolvedCardAttribute',
        attribute: 'energyGeneration',
        amount: 1,
        duration: 'permanent',
      },
    ]);
  });

  it('should push a field effect for duration: untilStartOfNextTurn', () => {
    const G = createTestGameState();
    const cardId = 'test-card';
    const card = createTestCard({ gameCardId: cardId, energyGeneration: 1 });
    G.playerField.frontLine = [card];

    const action: GainEnergyGenerationAction = {
      type: 'gainEnergyGeneration',
      amount: 1,
      duration: 'untilStartOfNextTurn',
    };
    gainEnergyGenerationHandler(G, action, cardId, '0');

    expect(card.energyGeneration).toBe(1); // Unchanged
    expect(G.fieldEffects.length).toBe(1);
    expect(G.fieldEffects[0]).toMatchObject({
      type: 'resolvedCardAttribute',
      attribute: 'energyGeneration',
      amount: 1,
      duration: 'untilStartOfNextTurn',
    });
  });

  it('should return 0 if card is not found', () => {
    const G = createTestGameState();
    const action: GainEnergyGenerationAction = { type: 'gainEnergyGeneration', amount: 1 };
    const result = gainEnergyGenerationHandler(G, action, 'missing-card', '0');
    expect(result).toBe(0);
  });
});

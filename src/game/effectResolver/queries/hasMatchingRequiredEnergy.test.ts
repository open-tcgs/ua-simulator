import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { getEffectiveCardColors } from './getEffectiveCardColors';
import { hasMatchingRequiredEnergy } from './hasMatchingRequiredEnergy';

describe('hasMatchingRequiredEnergy', () => {
  it('combines generated colors only for the flagged card instance in hand', () => {
    const card = createTestCard({
      gameCardId: 'in-hand',
      color: 'purple',
      allowMixedEnergyFromHand: true,
    });
    const outsideHand = { ...card, gameCardId: 'in-sideline' };
    const ordinary = { ...card, gameCardId: 'ordinary', allowMixedEnergyFromHand: false };
    const G = createTestGameState({
      playerField: createTestField({
        hand: [card, ordinary],
        sidelined: [outsideHand],
        energyLine: [
          createTestCard({ color: 'yellow', energyGeneration: 2 }),
          createTestCard({ color: 'blue', energyGeneration: 2 }),
        ],
      }),
    });

    expect(hasMatchingRequiredEnergy(G, G.playerField, '0', card, 4)).toBe(true);
    expect(hasMatchingRequiredEnergy(G, G.playerField, '0', card, 5)).toBe(false);
    expect(hasMatchingRequiredEnergy(G, G.playerField, '0', outsideHand, 4)).toBe(false);
    expect(hasMatchingRequiredEnergy(G, G.playerField, '0', ordinary, 4)).toBe(false);
    expect(getEffectiveCardColors(card)).toEqual(['purple']);
  });
});

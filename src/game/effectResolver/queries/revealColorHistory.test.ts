import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { recordPublicRevealBatch } from '../mutators/recordPublicReveal';
import { historyCheckHandler } from '../conditions/historyCheck';

describe('captured intrinsic colors in reveal history', () => {
  it('retains all-color and required-energy matching after leaving live lookup', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'promo',
      type: 'event',
      color: 'yellow',
      requiredEnergy: 4,
      intrinsicColorIdentity: { colors: 'all', requiredEnergyColors: 'all' },
    });
    G.playerField.deck = [card];
    recordPublicRevealBatch(G, [card.gameCardId], '0', { from: 'deck' });
    G.playerField.deck = [];
    expect(
      historyCheckHandler(
        G,
        {
          type: 'historyCheck',
          value: 'revealedFromDeckThisTurn',
          restrictions: { type: 'event', color: ['green'], energyMin: 4 },
        },
        'source',
        '0',
      ),
    ).toBe(true);
    expect(
      historyCheckHandler(
        G,
        {
          type: 'historyCheck',
          value: 'revealedFromDeckThisTurn',
          restrictions: { color: ['blue'], energyMax: 3 },
        },
        'source',
        '0',
      ),
    ).toBe(false);
  });

  it('preserves scalar fallback for legacy reveal snapshots', () => {
    const G = createTestGameState();
    G.turnHistory.events.push({
      type: 'reveal',
      cardId: 'legacy',
      playerId: '0',
      from: 'deck',
      cardSnapshot: {
        cardNumber: 'TEST',
        name: 'Legacy',
        type: 'event',
        color: 'yellow',
        baseRequiredEnergy: 4,
        apCost: 1,
      },
    });
    expect(
      historyCheckHandler(
        G,
        {
          type: 'historyCheck',
          value: 'revealedFromDeckThisTurn',
          restrictions: { color: ['green'] },
        },
        'source',
        '0',
      ),
    ).toBe(false);
  });
});

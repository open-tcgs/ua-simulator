import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../test/factories';
import { moveCard } from '../effectResolver/mutators/moveCard';
import { saveBpReferenceHandler } from './saveBpReference';

describe('saveBpReferenceHandler', () => {
  it('snapshots the revealed card before it moves and does not change its real BP', () => {
    const revealed = createTestCard({
      gameCardId: 'revealed-card',
      type: 'character',
      power: 3000,
    });
    const G = createTestGameState({
      playerField: createTestField({ hand: [revealed] }),
      activeResolution: {
        playerId: '0',
        lastMovedCardId: revealed.gameCardId,
      },
    });
    const action = { type: 'saveBpReference' as const, resultKey: 'revealed-bp' };

    expect(saveBpReferenceHandler(G, action, 'tree', '0', 1)).toBe(1);
    expect(G.activeResolution?.savedBpReferences?.['revealed-bp']).toEqual({
      cardId: 'revealed-card',
      ownerId: '0',
      originalZone: 'hand',
      unmodifiedBp: 3000,
      resolvedBp: 3000,
      decidedModifierIds: [],
      complete: false,
    });

    moveCard(G, revealed.gameCardId, 'deck', 'tree', undefined, 'ability', 'bottom');

    expect(revealed.power).toBe(3000);
    expect(G.playerField.hand).toHaveLength(0);
    expect(G.playerField.deck[0]?.gameCardId).toBe('revealed-card');
    expect(G.activeResolution?.savedBpReferences?.['revealed-bp']?.unmodifiedBp).toBe(3000);
    expect(G.activeResolution?.savedBpReferences?.['revealed-bp']?.resolvedBp).toBe(3000);
  });

  it('leaves the running count unchanged when the action cannot capture a card', () => {
    const G = createTestGameState({ activeResolution: { playerId: '0' } });
    const action = { type: 'saveBpReference' as const, resultKey: 'missing' };

    expect(saveBpReferenceHandler(G, action, 'tree', '0', 4)).toBe(4);
    expect(G.activeResolution?.savedBpReferences).toBeUndefined();
  });
});

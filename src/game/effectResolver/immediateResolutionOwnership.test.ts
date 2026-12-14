import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { playCardLogic } from './mutators/playCardLogic';
import { moveCard } from './mutators/moveCard';

describe('Immediate resolution ownership', () => {
  it('keeps Player 2 event cards on Player 2s sideline after immediate onPlayed resolution', () => {
    const G = createTestGameState();
    const eventCard = createTestCard({
      gameCardId: 'p2-event',
      type: 'event',
      abilities: [
        {
          id: 'p2-event-draw',
          timing: 'onPlayed',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });

    G.playerTwoField.hand = [eventCard];

    playCardLogic(G, '1', eventCard.gameCardId, 'frontLine');

    expect(G.playerTwoField.sidelined.some((c) => c.gameCardId === eventCard.gameCardId)).toBe(
      true,
    );
    expect(G.playerField.sidelined.some((c) => c.gameCardId === eventCard.gameCardId)).toBe(false);
    expect(G.resolution.some((c) => c.gameCardId === eventCard.gameCardId)).toBe(false);
  });

  it('keeps Player 2 revealed life cards on Player 2s sideline when moved from resolution using reveal history', () => {
    const G = createTestGameState();
    const triggerCard = createTestCard({
      gameCardId: 'p2-trigger',
    });

    G.resolution.push(triggerCard);
    G.turnHistory.events.push({
      type: 'reveal',
      cardId: triggerCard.gameCardId,
      playerId: '1',
      reason: 'lifeDamage',
      timing: 'onTrigger',
    });

    moveCard(G, triggerCard.gameCardId, 'sidelined');

    expect(G.playerTwoField.sidelined.some((c) => c.gameCardId === triggerCard.gameCardId)).toBe(
      true,
    );
    expect(G.playerField.sidelined.some((c) => c.gameCardId === triggerCard.gameCardId)).toBe(
      false,
    );
    expect(G.resolution.some((c) => c.gameCardId === triggerCard.gameCardId)).toBe(false);
  });
});

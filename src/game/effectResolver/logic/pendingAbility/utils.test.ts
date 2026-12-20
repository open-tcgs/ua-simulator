import { createTestCard } from '../../../test/factories';
import { describe, it, expect } from 'vitest';
import { cleanupComplete, finishCurrentAndTryNext } from './utils';
import { createTestGameState } from '../../../test/factories';

describe('pendingAbility utils', () => {
  describe('cleanupComplete', () => {
    it('should reset activeResolution and preserve publicReveals until the next chain', () => {
      const G = createTestGameState();
      G.activeResolution = { phase: 'ITERATING_ACTIONS' };
      G.publicReveals = [{ cardId: 'c1', playerId: '0', timestamp: 123 }];
      G.lastPublicReveal = G.publicReveals[0];

      const result = cleanupComplete(G, '0');

      expect(G.activeResolution).toBeUndefined();
      expect(G.publicReveals).toEqual([{ cardId: 'c1', playerId: '0', timestamp: 123 }]);
      expect(G.lastPublicReveal).toEqual({ cardId: 'c1', playerId: '0', timestamp: 123 });
      expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
    });

    it('should move event cards from field to sidelined', () => {
      const G = createTestGameState();
      const eventCard = createTestCard();
      eventCard.type = 'event';
      eventCard.gameCardId = 'event-1';

      G.playerField.frontLine = [eventCard];

      cleanupComplete(G, '0');

      expect(G.playerField.frontLine).toEqual([]);
      expect(G.playerField.sidelined).toContainEqual(eventCard);
    });
  });

  describe('finishCurrentAndTryNext', () => {
    it('should shift pendingAbilities and reset activeResolution', () => {
      const G = createTestGameState();
      const ability1 = { id: 'a1', timing: 'onPlayed' as const, actions: [] };
      const ability2 = { id: 'a2', timing: 'onPlayed' as const, actions: [] };
      G.pendingAbilities = [
        { ability: ability1, sourceCardId: 's1', playerId: '0' },
        { ability: ability2, sourceCardId: 's2', playerId: '0' },
      ];
      G.activeResolution = { phase: 'ITERATING_ACTIONS' };

      finishCurrentAndTryNext(G, '0');

      expect(G.pendingAbilities.length).toBe(1);
      expect(G.pendingAbilities[0].ability.id).toBe('a2');
      expect(G.activeResolution).toBeUndefined();
    });

    it('should move card to defaultDestinationZone if in temporary zone', () => {
      const G = createTestGameState();
      const card = createTestCard();
      card.gameCardId = 's1';
      G.playerField.deck = [card];

      G.pendingAbilities = [
        {
          ability: { id: 'a1', timing: 'onPlayed' as const, actions: [] },
          sourceCardId: 's1',
          playerId: '0',
          defaultDestinationZone: 'hand',
        },
      ];

      finishCurrentAndTryNext(G, '0');

      expect(G.playerField.deck).toEqual([]);
      expect(G.playerField.hand).toContainEqual(card);
    });

    it('preserves an explicitly placed onPlayed event in the deck', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'event-bottom', type: 'event' });
      G.playerField.deck = [card];
      G.pendingAbilities = [
        {
          ability: { id: 'a1', timing: 'onPlayed' as const, actions: [] },
          sourceCardId: card.gameCardId,
          playerId: '0',
          defaultDestinationZone: 'sidelined',
        },
      ];

      finishCurrentAndTryNext(G, '0');

      expect(G.playerField.deck).toContainEqual(card);
      expect(G.playerField.sidelined).not.toContainEqual(card);
    });

    it('flushes leftover deferred under-cards before dropping the resolution', () => {
      const G = createTestGameState();
      const host = createTestCard({ gameCardId: 'attachmentMover-flush' });
      host.cardsUnder = [
        { ...createTestCard({ gameCardId: 'attachmentMover-flush-tucked' }), visibility: 'private' },
      ];
      G.playerField.sidelined = [host];
      G.pendingAbilities = [
        {
          ability: {
            id: 'attachmentMover-flush-retrieve',
            timing: 'activateMain',
            actions: [
              { type: 'moveToZone', sourceZone: 'under', target: 'self', destinationZone: 'hand' },
            ],
          },
          sourceCardId: 'attachmentMover-flush',
          playerId: '0',
          deferredStackSplits: ['attachmentMover-flush'],
        },
      ];

      finishCurrentAndTryNext(G, '0');

      expect(G.playerField.sidelined.map((c) => c.gameCardId)).toEqual([
        'attachmentMover-flush',
        'attachmentMover-flush-tucked',
      ]);
      expect(
        G.playerField.sidelined.find((c) => c.gameCardId === 'attachmentMover-flush')?.cardsUnder,
      ).toEqual([]);
    });
  });
});

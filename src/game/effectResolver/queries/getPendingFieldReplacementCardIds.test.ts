import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { getPendingFieldReplacementCardIds } from './getPendingFieldReplacementCardIds';

describe('getPendingFieldReplacementCardIds', () => {
  it('excludes completed plays owned by the pending batch', () => {
    const G = createTestGameState({
      activeResolution: {
        playerId: '0',
        sourceCardId: 'event',
        correlationId: 'current-batch',
        completedActionResults: {
          plays: { kind: 'play', entries: [{ cardId: 'first-play', raid: false }] },
        },
      },
      pendingPlayCard: {
        cardId: 'second-play',
        playerId: '0',
        targetZone: 'frontLine',
        resting: false,
        saveResultAs: 'plays',
        savedResultOwner: { correlationId: 'current-batch', sourceCardId: 'event' },
      },
    });
    G.playerField.frontLine = ['original', 'first-play'].map((gameCardId) =>
      createTestCard({ gameCardId }),
    );

    expect(getPendingFieldReplacementCardIds(G, '0', 'frontLine')).toEqual(['original']);
    G.activeResolution!.correlationId = 'later-resolution';
    expect(getPendingFieldReplacementCardIds(G, '0', 'frontLine')).toEqual([
      'original',
      'first-play',
    ]);
  });
});

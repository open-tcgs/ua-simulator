import { describe, expect, it } from 'vitest';
import { createTestGameState } from './test/factories';
import { redactPrivateDeckWindowState } from './createGame';

describe('BP reference player view', () => {
  it.each(['1', null])(
    'redacts saved hand references for viewer %s without mutating authority',
    (viewerId) => {
      const G = createTestGameState({
        activeResolution: {
          playerId: '0',
          completedActionResults: {
            played: {
              kind: 'play',
              entries: [{ cardId: 'completed-card', fromZone: 'deck', raid: true }],
            },
          },
          savedBpReferences: {
            hand: {
              cardId: 'private-hand-card',
              ownerId: '0',
              originalZone: 'hand',
              unmodifiedBp: 3000,
              resolvedBp: 3000,
              decidedModifierIds: [],
              complete: false,
            },
          },
          pendingBpReferenceDecision: {
            resultKey: 'hand',
            actionIndex: 3,
            modifierId: 'modifier',
            modifierSourceCardId: 'crusch',
            amount: 1000,
            playerId: '0',
          },
        },
      });
      const original = structuredClone(G);
      const view = redactPrivateDeckWindowState(G, viewerId);
      expect(view.activeResolution?.completedActionResults).toBeUndefined();
      expect(view.activeResolution?.savedBpReferences).toBeUndefined();
      expect(view.activeResolution?.pendingBpReferenceDecision).toBeUndefined();
      expect(JSON.stringify(view)).not.toContain('private-hand-card');
      expect(G).toEqual(original);
      expect(redactPrivateDeckWindowState(G, '0')).toBe(G);
    },
  );
});

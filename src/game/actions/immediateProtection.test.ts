import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { modifyBPHandler } from './modifyBP';
import { sidelineHandler } from './sideline';

describe('source-specific protection during immediate effects', () => {
  it.each(['character', 'event'] as const)(
    'checks the %s source without an active resolution',
    (sourceType) => {
      const G = createTestGameState();
      const target = createTestCard({
        gameCardId: 'protected',
        power: 4000,
        abilities: [
          {
            id: 'protection',
            timing: 'continuous',
            actions: [],
            protection: [
              {
                sources: ['character'],
                actions: ['modifyBP', 'sideline'],
                sourceOwner: 'opponent',
                enforcement: { mode: 'block' },
              },
            ],
          },
        ],
      });
      const source = createTestCard({ gameCardId: 'source', type: sourceType });
      G.playerField.frontLine = [target];
      G.playerTwoField.frontLine = [source];
      G.activeResolution = undefined;

      modifyBPHandler(
        G,
        {
          type: 'modifyBP',
          target: 'all',
          restrictions: { targetField: 'opponent', zones: ['frontLine'] },
          amount: -1000,
          duration: 'turn',
        },
        source.gameCardId,
        '1',
        0,
      );
      expect(resolvedBpDelta(G, target)).toBe(sourceType === 'character' ? 0 : -1000);
      sidelineHandler(
        G,
        {
          type: 'sideline',
          target: 'all',
          restrictions: { targetField: 'opponent', zones: ['frontLine'] },
        },
        source.gameCardId,
        '1',
        0,
      );
      expect(G.playerField.frontLine.some((card) => card?.gameCardId === target.gameCardId)).toBe(
        sourceType === 'character',
      );
      expect(G.playerField.sidelined.some((card) => card.gameCardId === target.gameCardId)).toBe(
        sourceType === 'event',
      );
    },
  );
});

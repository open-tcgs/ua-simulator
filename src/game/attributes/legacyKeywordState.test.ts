import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { normalizeLegacyLiveKeywords } from './legacyKeywordState';

describe('legacy live keyword normalization', () => {
  it('removes a recoverable cache entry and keeps a resolved grant and unknown slot', () => {
    const card = createTestCard({
      gameCardId: 'legacy-keyword-holder',
      abilities: [
        {
          id: 'condition-keywords',
          timing: 'continuous',
          actions: [
            { type: 'gainKeyword', keyword: 'impact', count: 3 },
            { type: 'gainKeyword', keyword: 'nullifyImpact' },
          ],
        },
      ],
      tempKeywords: {
        impact: { name: 'impact', value: 3, grantedValue: 1 },
        nullifyImpact: { name: 'nullifyImpact', value: 1 },
        doubleBlock: { name: 'doubleBlock', value: 1 },
      },
    });
    const G = createTestGameState();
    G.playerField.frontLine = [card];

    const normalized = normalizeLegacyLiveKeywords(G);

    expect(normalized.playerField.frontLine[0]?.tempKeywords).toEqual({
      impact: { name: 'impact', value: 1, grantedValue: 1 },
      doubleBlock: { name: 'doubleBlock', value: 1 },
    });
    expect(card.tempKeywords).toEqual({
      impact: { name: 'impact', value: 3, grantedValue: 1 },
      nullifyImpact: { name: 'nullifyImpact', value: 1 },
      doubleBlock: { name: 'doubleBlock', value: 1 },
    });
    expect(normalized.playerTwoField).toBe(G.playerTwoField);
    expect(normalizeLegacyLiveKeywords(normalized)).toBe(normalized);
  });

  it('keeps an explicitly timed grant from older saves that lack the amount marker', () => {
    const card = createTestCard({
      gameCardId: 'old-timed-impact',
      abilities: [
        {
          id: 'passive-impact',
          timing: 'continuous',
          actions: [{ type: 'gainKeyword', keyword: 'impact' }],
        },
      ],
      tempKeywords: {
        impact: { name: 'impact', value: 2, duration: 'untilStartOfNextTurn', sourcePlayerId: '1' },
      },
    });
    const G = createTestGameState();
    G.playerTwoField.energyLine = [card];

    expect(normalizeLegacyLiveKeywords(G)).toBe(G);
  });
});

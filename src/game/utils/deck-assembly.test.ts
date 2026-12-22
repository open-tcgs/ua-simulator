import { describe, expect, it, vi } from 'vitest';
import { assembleGameReadyDeck } from './deck-assembly';
import type { CardInstance } from '../../types/card/publicTypes';

describe('deck assembly failure reporting', () => {
  it('reports one warning for four failed copies and preserves every placeholder', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const error = new Error('Missing registry card');
      const lookup = vi.fn(() => { throw error; });
      const result = assembleGameReadyDeck({ 'UA40BT/REZ-1-033': 4 }, lookup);
      expect(lookup).toHaveBeenCalledTimes(4);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('4 card(s)'), error);
      expect(result.deck).toEqual([]);
      expect(result.missingCards).toHaveLength(4);
      expect(new Set(result.missingCards.map(card => card.gameCardId)).size).toBe(4);
    } finally {
      warn.mockRestore();
    }
  });

  it('reports original AP and generated padding separately on each assembly', () => {
    const report = vi.fn();
    const lookup = () => { throw new Error('Missing'); };
    const counts = { 'UA40BT/REZ-1-033': 4, 'UA40BT/REZ-1-034': 2, 'UA40BT/REZ-1-AP01': 1 };
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = assembleGameReadyDeck(counts, lookup, undefined, report);
      expect(result.missingCards).toHaveLength(6);
      expect(result.apCards).toHaveLength(3);
    }
    expect(report.mock.calls.map(([failure]) => [failure.cardNumber, failure.quantity, failure.section])).toEqual([
      ['UA40BT/REZ-1-033', 4, 'main'],
      ['UA40BT/REZ-1-034', 2, 'main'],
      ['UA40BT/REZ-1-AP01', 1, 'ap'],
      ['UA40BT/REZ-1-AP01', 2, 'padding'],
      ['UA40BT/REZ-1-033', 4, 'main'],
      ['UA40BT/REZ-1-034', 2, 'main'],
      ['UA40BT/REZ-1-AP01', 1, 'ap'],
      ['UA40BT/REZ-1-AP01', 2, 'padding'],
    ]);
  });

  it('retains unexpected errors such as missing instance IDs', () => {
    const report = vi.fn();
    const result = assembleGameReadyDeck({ 'UA40BT/REZ-1-033': 4 }, () => ({} as CardInstance), undefined, report);
    expect(result.missingCards).toHaveLength(4);
    expect(report).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      quantity: 4,
      section: 'main',
      error: expect.objectContaining({ message: expect.stringContaining('missing gameCardId') }),
    }));
  });
});

import { describe, expect, it, vi } from 'vitest';
import { freeze, produce } from 'immer';
import { createTestCard, createTestGameState } from '../../test/factories';
import { decisionCardContainer, withDecisionQueryContext } from './decisionQueryContext';
import { findCardContainer } from './findCardContainer';
import { getPower } from './getPower';
import { getEffectiveMergedKeywordValue, getEffectiveMergedKeywordValues } from './cardKeywords';

function fixture() {
  const card = createTestCard({
    gameCardId: 'scoped-card',
    power: 3000,
    abilities: [
      {
        id: 'own-turn',
        timing: 'duringYourTurn',
        actions: [
          { type: 'modifyBP', amount: 1000, target: 'self' },
          { type: 'gainKeyword', keyword: 'impact', target: 'self' },
        ],
      },
    ],
  });
  const G = createTestGameState();
  G.playerField.frontLine = [card];
  return freeze(G, true);
}

describe('decision query scope', () => {
  it('preserves turn, owner and card-object distinctions across mixed query callers', () => {
    const G = fixture(),
      card = G.playerField.frontLine[0];
    const read = () => [
      getPower(card, G, '0', '0'),
      getPower(card, G, '0', '1'),
      getPower(card, G, '1', '1'),
      getPower({ ...card, tempBP: 500 }, G, '0', '0'),
      ...getEffectiveMergedKeywordValues(card, ['impact', 'snipe'], G, '0'),
      getEffectiveMergedKeywordValue(card, 'impact', G, '0'),
      getEffectiveMergedKeywordValue(card, 'impact', G, '1'),
    ];
    const expected = read();
    expect(expected.slice(0, 4)).toEqual([4000, 3000, 3000, 4500]);
    withDecisionQueryContext(G, () => {
      expect(read()).toEqual(expected);
      expect(read()).toEqual(expected);
    });
  });

  it('does not reuse location or power through probe mutations and live draft writes', () => {
    const G = fixture();
    withDecisionQueryContext(G, () => {
      expect(findCardContainer(G, 'scoped-card')?.zone).toBe('frontLine');
      expect(getPower(G.playerField.frontLine[0], G, '0', '0')).toBe(4000);
      const probe = structuredClone(G);
      expect(findCardContainer(probe, 'scoped-card')?.zone).toBe('frontLine');
      probe.playerField.hand.push(probe.playerField.frontLine.pop()!);
      expect(findCardContainer(probe, 'scoped-card')?.zone).toBe('hand');
      const next = produce(G, (draft) => {
        withDecisionQueryContext(draft, () => {
          expect(getPower(draft.playerField.frontLine[0], draft, '0', '0')).toBe(4000);
          draft.playerField.frontLine[0].tempBP = 500;
          expect(getPower(draft.playerField.frontLine[0], draft, '0', '0')).toBe(4500);
          draft.playerField.hand.push(draft.playerField.frontLine.pop()!);
          expect(findCardContainer(draft, 'scoped-card')?.zone).toBe('hand');
        });
      });
      expect(findCardContainer(next, 'scoped-card')?.zone).toBe('hand');
      expect(findCardContainer(G, 'scoped-card')?.zone).toBe('frontLine');
    });
  });

  it('keeps fresh location wrappers and unchanged container identity', () => {
    const G = fixture();
    withDecisionQueryContext(G, () => {
      const first = findCardContainer(G, 'scoped-card')!;
      first.zone = 'corrupted-wrapper';
      const second = findCardContainer(G, 'scoped-card')!;
      expect(second.zone).toBe('frontLine');
      expect(second.container).toBe(G.playerField.frontLine);
      expect(second).not.toBe(first);
      expect(findCardContainer(G, 'absent')).toBeNull();
    });
  });

  it('restores nested scopes on exceptions and drops results after the decision', () => {
    const G = fixture(),
      read = vi.fn(() => null);
    const query = () => decisionCardContainer(G, 'absent', read);
    withDecisionQueryContext(G, () => {
      query();
      query();
      expect(read).toHaveBeenCalledTimes(1);
      expect(() =>
        withDecisionQueryContext(G, () => {
          query();
          throw Error('probe');
        }),
      ).toThrow('probe');
      query();
      expect(read).toHaveBeenCalledTimes(2);
    });
    query();
    expect(read).toHaveBeenCalledTimes(3);
    withDecisionQueryContext(G, query);
    expect(read).toHaveBeenCalledTimes(4);
  });

  it('discards an earlier location when the next decision follows a move', () => {
    const G = fixture();
    withDecisionQueryContext(G, () =>
      expect(findCardContainer(G, 'scoped-card')?.zone).toBe('frontLine'),
    );
    const next = produce(G, (draft) => {
      draft.playerField.hand.push(draft.playerField.frontLine.pop()!);
    });
    withDecisionQueryContext(next, () =>
      expect(findCardContainer(next, 'scoped-card')?.zone).toBe('hand'),
    );
  });
});

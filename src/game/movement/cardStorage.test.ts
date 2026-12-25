import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { createTestCard, createTestField, createTestGameState } from '../test/factories';
import { cardStorage } from './cardStorage';

describe('card storage', () => {
  it('keeps live draft containers updated during transfers and indexed placement', () => {
    const first = createTestCard({ gameCardId: 'first' });
    const second = createTestCard({ gameCardId: 'second' });
    const existing = createTestCard({ gameCardId: 'existing' });
    const replacement = createTestCard({ gameCardId: 'replacement' });
    const state = createTestGameState({
      playerField: createTestField({ deck: [first, second], hand: [existing] }),
    });

    const next = produce(state, (draft) => {
      const { deck, hand } = draft.playerField;
      const taken = cardStorage.remove(deck, -2, 2);
      cardStorage.insert(hand, taken, 0);
      expect(findCardContainer(draft, 'first')?.container).toBe(hand);
      expect(hand.map((card) => card.gameCardId)).toEqual(['first', 'second', 'existing']);
      cardStorage.replaceAt(hand, 1, replacement);
      expect(draft.playerField.hand).toBe(hand);
    });

    expect(next.playerField.deck).toEqual([]);
    expect(next.playerField.hand.map((card) => card.gameCardId)).toEqual([
      'first',
      'replacement',
      'existing',
    ]);
    expect(state.playerField.deck).toEqual([first, second]);
  });

  it('supports whole-zone replacement and creates attachments only when needed', () => {
    const host = createTestCard({ gameCardId: 'host', cardsUnder: undefined });
    const child = createTestCard({ gameCardId: 'child' });
    const field = createTestField({ frontLine: [host], hand: [child] });
    const attachments = cardStorage.ensureAttachments(host);
    cardStorage.insert(attachments, field.hand);
    cardStorage.replaceZone(field, 'hand', []);

    expect(field.hand).toEqual([]);
    expect(host.cardsUnder).toBe(attachments);
    expect(cardStorage.ensureAttachments(host)).toBe(attachments);
    expect(host.cardsUnder).toEqual([child]);
    cardStorage.replaceZone(host, 'cardsUnder', undefined);
    expect(host.cardsUnder).toBeUndefined();
  });
});

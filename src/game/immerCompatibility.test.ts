import { describe, expect, it } from 'vitest';
import legacyProduce, { freeze, isDraft, produce } from 'immer';
import { Client } from 'boardgame.io/client';
import { INVALID_MOVE } from 'boardgame.io/core';
import { readOwn } from './effectResolver/queries/readDraftValue';

describe('boardgame.io immutable update compatibility', () => {
  it('supports both producer imports and current draft descriptor reads', () => {
    expect(legacyProduce).toBe(produce);
    const base = freeze(
      {
        cards: [
          { id: 'a', value: 1 },
          { id: 'b', value: 2 },
        ],
        stable: {},
      },
      true,
    );
    const next = produce(base, (draft) => {
      expect(isDraft(draft)).toBe(true);
      draft.cards[0].value = 3;
      expect(readOwn(draft.cards[0], 'value')).toBe(3);
      const moved = draft.cards.shift()!;
      draft.cards.push(moved);
      draft.cards.find((card) => card.id === 'a')!.value = 4;
    });
    expect(base.cards[0].value).toBe(1);
    expect(next.cards[1].value).toBe(4);
    expect(next.stable).toBe(base.stable);
    expect(Object.isFrozen(next.cards[1])).toBe(true);
    expect(
      produce(base, (draft) => {
        void draft.cards[0].value;
      }),
    ).toBe(base);
  });

  it('keeps boardgame.io public moves transactional, including INVALID_MOVE', () => {
    const client = Client({
      game: {
        name: 'immer-compatibility',
        setup: () => ({ cards: [{ id: 'a', value: 1 }], stable: { value: 7 } }),
        moves: {
          change: ({ G }) => {
            G.cards[0].value++;
          },
          reject: ({ G }) => {
            G.cards[0].value = 999;
            return INVALID_MOVE;
          },
        },
      },
    });
    const initial = client.getState()!.G;
    client.moves.change();
    const changed = client.getState()!.G;
    expect(changed.cards[0].value).toBe(2);
    expect(initial.cards[0].value).toBe(1);
    client.moves.reject();
    expect(client.getState()!.G.cards[0].value).toBe(2);
    expect(changed.cards[0].value).toBe(2);
    expect(Object.isFrozen(changed.cards[0])).toBe(true);
  });
});

import { isDraft, produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { rawArrayValues, readOwn } from './readDraftValue';

describe('readDraftValue', () => {
  it('reads current Proxy draft values without drafting nested entries', () => {
    const state = {
      cards: [{ gameCardId: 'original', abilities: [] as Array<{ id: string }> }],
    };
    const addedCard = {
      gameCardId: 'added',
      abilities: [{ id: 'added-ability' }],
    };

    produce(state, (draft) => {
      draft.cards = [addedCard];

      const rawCards = rawArrayValues<{
        gameCardId: string;
        abilities: Array<{ id: string }>;
      }>(readOwn<object>(draft, 'cards'));
      expect(rawCards.map((card) => card.gameCardId)).toEqual(['added']);

      const card = rawCards[0];
      if (!card) throw new Error('Expected the added card');
      expect(isDraft(card)).toBe(false);

      const rawAbilities = rawArrayValues<{ id: string }>(readOwn<object>(card, 'abilities'));
      expect(rawAbilities.map((ability) => ability.id)).toEqual(['added-ability']);

      const ability = rawAbilities[0];
      if (!ability) throw new Error('Expected the added ability');
      expect(isDraft(ability)).toBe(false);
    });
  });
});

import { describe, expect, it } from 'vitest';
import { createTestCard } from '../../test/factories';
import { getDisplayableCardsUnder } from './getDisplayableCardsUnder';

describe('getDisplayableCardsUnder', () => {
  it('returns all cards under for a non-raided card', () => {
    const underOne = createTestCard({ gameCardId: 'under-one', name: 'Under One' });
    const underTwo = createTestCard({ gameCardId: 'under-two', name: 'Under Two' });
    const card = createTestCard({
      gameCardId: 'parent',
      cardsUnder: [underOne, underTwo],
    });

    expect(getDisplayableCardsUnder(card).map((underCard) => underCard.gameCardId)).toEqual([
      'under-one',
      'under-two',
    ]);
  });

  it('returns an empty list when a raided card only has its base under it', () => {
    const baseCard = createTestCard({ gameCardId: 'raid-base', name: 'Raid Base' });
    const card = createTestCard({
      gameCardId: 'raid-parent',
      isRaided: true,
      raidedCard: 'raid-base',
      cardsUnder: [baseCard],
    });

    expect(getDisplayableCardsUnder(card)).toEqual([]);
  });

  it('excludes the raid base and keeps extra under-cards', () => {
    const baseCard = createTestCard({ gameCardId: 'raid-base', name: 'Raid Base' });
    const extraCard = createTestCard({ gameCardId: 'extra-card', name: 'Extra Card' });
    const card = createTestCard({
      gameCardId: 'raid-parent',
      isRaided: true,
      raidedCard: 'raid-base',
      cardsUnder: [baseCard, extraCard],
    });

    expect(getDisplayableCardsUnder(card).map((underCard) => underCard.gameCardId)).toEqual([
      'extra-card',
    ]);
  });

  it('falls back to raw cardsUnder when a raided card has no raidedCard id', () => {
    const underCard = createTestCard({ gameCardId: 'under-one', name: 'Under One' });
    const card = createTestCard({
      gameCardId: 'raid-parent',
      isRaided: true,
      raidedCard: undefined,
      cardsUnder: [underCard],
    });

    expect(getDisplayableCardsUnder(card).map((displayCard) => displayCard.gameCardId)).toEqual([
      'under-one',
    ]);
  });
});

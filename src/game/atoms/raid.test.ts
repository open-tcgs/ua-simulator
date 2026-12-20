import { describe, expect, it } from 'vitest';
import { createTestCard } from '../test/factories';
import { applyRaid, applySteppedRaid } from './raid';

describe('applyRaid', () => {
  it.each([false, true])(
    'clears applied effects when tucking a Raid target (stepped: %s)',
    (isRaided) => {
      const ability = { id: 'printed', timing: 'onPlayed' as const, actions: [] };
      const target = createTestCard({
        gameCardId: 'target',
        isRaided,
        abilities: [ability],
        tempAbilities: [{ ...ability, id: 'temporary' }],
        tempEnergyGeneration: 1,
        tempBP: 500,
        tempBPEffects: [{ amount: 500, duration: 'untilStartOfNextTurn' }],
        tempKeywords: { impact: { name: 'impact', value: 1 } },
        abilitiesSuppressed: true,
        suppressedTimings: ['onPlayed'],
        suppressionEffects: [{ duration: 'turn' }],
      });

      const raided = applyRaid(createTestCard({ gameCardId: 'incoming' }), target);

      expect(raided.cardsUnder?.[0]).toMatchObject({
        gameCardId: 'target',
        abilities: [ability],
        tempAbilities: [],
        tempEnergyGeneration: 0,
        tempBP: 0,
        tempBPEffects: [],
        tempKeywords: {},
        abilitiesSuppressed: false,
        suppressedTimings: [],
        suppressionEffects: [],
      });
      expect(target.tempAbilities).toHaveLength(1);
      expect(target.tempEnergyGeneration).toBe(1);
    },
  );

  it.each(['private', 'hidden'] as const)(
    'makes a %s Raid card public without revealing private attachments',
    (visibility) => {
      const attachment = createTestCard({ gameCardId: 'attachment', visibility: 'private' });
      const base = createTestCard({ gameCardId: 'base', cardsUnder: [attachment] });
      const incoming = createTestCard({ gameCardId: 'incoming', visibility });

      const firstRaid = applyRaid(incoming, base);
      expect(firstRaid.visibility).toBe('public');
      expect(firstRaid.cardsUnder?.map((card) => card.visibility)).toEqual(['public', 'private']);

      const steppedRaid = applyRaid(
        createTestCard({ gameCardId: 'next-raid', visibility }),
        firstRaid,
      );
      expect(steppedRaid.visibility).toBe('public');
      expect(steppedRaid.cardsUnder?.map((card) => card.visibility)).toEqual([
        'private',
        'public',
        'private',
      ]);
      expect(incoming.visibility).toBe(visibility);
    },
  );

  it('keeps every card under the base directly under the raided card', () => {
    const fixtureDG = createTestCard({
      gameCardId: 'fixtureDG-under-base',
      name: 'SampleDT',
      visibility: 'private',
    });
    const otherUnderCard = createTestCard({
      gameCardId: 'other-under-base',
      name: 'Other Under Card',
      visibility: 'private',
    });
    const baseCard = createTestCard({
      gameCardId: 'fixtureAO-base',
      name: 'SampleAT',
      cardsUnder: [fixtureDG, otherUnderCard],
    });
    const raidCard = createTestCard({
      gameCardId: 'sample-raid-unit-raid',
      name: 'SampleAI',
    });

    const raidedCard = applyRaid(raidCard, baseCard);

    expect(raidedCard.cardsUnder?.map((card) => card.gameCardId)).toEqual([
      'fixtureAO-base',
      'fixtureDG-under-base',
      'other-under-base',
    ]);
    expect(raidedCard.cardsUnder?.[0]).toMatchObject({
      gameCardId: 'fixtureAO-base',
      visibility: 'public',
      cardsUnder: [],
    });
    expect(raidedCard.cardsUnder?.slice(1).map((card) => card.visibility)).toEqual([
      'private',
      'private',
    ]);
  });

  it('delegates to applySteppedRaid when targetCard is already raided', () => {
    const fixtureDWBase = createTestCard({
      gameCardId: 'fixtureDW-base',
      name: 'SampleEK',
      visibility: 'public',
    });
    const fixtureAZRaid = createTestCard({
      gameCardId: 'fixtureAZ-raid',
      name: 'SampleBF',
      isRaided: true,
      raidedCard: 'fixtureDW-base',
      cardsUnder: [fixtureDWBase],
    });
    const fixtureAYMechRaid = createTestCard({
      gameCardId: 'gl-raid',
      name: 'SampleBE SampleBF',
    });

    const result = applyRaid(fixtureAYMechRaid, fixtureAZRaid);

    expect(result.isRaided).toBe(true);
    expect(result.raidedCard).toBe('fixtureDW-base');
    expect(result.cardsUnder?.map((c) => c.gameCardId)).toEqual(['fixtureAZ-raid', 'fixtureDW-base']);
    // SampleBF becomes face-down (private)
    expect(result.cardsUnder?.[0]).toMatchObject({
      gameCardId: 'fixtureAZ-raid',
      visibility: 'private',
      cardsUnder: [],
    });
    // SampleEK remains face-up (public)
    expect(result.cardsUnder?.[1]).toMatchObject({
      gameCardId: 'fixtureDW-base',
      visibility: 'public',
      cardsUnder: [],
    });
  });

  it('applySteppedRaid stacks multiple levels correctly', () => {
    const fixtureDW = createTestCard({ gameCardId: 'fixtureDW', name: 'SampleEK', visibility: 'public' });
    const fixtureAZ = createTestCard({ gameCardId: 'fixtureAZ', name: 'SampleBF', visibility: 'private' });
    const fixtureAYMech = createTestCard({
      gameCardId: 'gl',
      name: 'SampleBE SampleBF',
      isRaided: true,
      raidedCard: 'fixtureDW',
      cardsUnder: [fixtureAZ, fixtureDW],
    });
    const arcFixtureAYMech = createTestCard({
      gameCardId: 'sample-arc-unit',
      name: 'Arc SampleBE SampleBF',
    });

    const result = applySteppedRaid(arcFixtureAYMech, fixtureAYMech);

    expect(result.isRaided).toBe(true);
    expect(result.raidedCard).toBe('fixtureDW');
    expect(result.cardsUnder?.map((c) => c.gameCardId)).toEqual(['gl', 'fixtureAZ', 'fixtureDW']);
    expect(result.cardsUnder?.[0].visibility).toBe('private');
    expect(result.cardsUnder?.[1].visibility).toBe('private');
    expect(result.cardsUnder?.[2].visibility).toBe('public');
  });
});

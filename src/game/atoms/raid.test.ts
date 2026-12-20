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
    const pochita = createTestCard({
      gameCardId: 'pochita-under-base',
      name: 'SampleDT',
      visibility: 'private',
    });
    const otherUnderCard = createTestCard({
      gameCardId: 'other-under-base',
      name: 'Other Under Card',
      visibility: 'private',
    });
    const baseCard = createTestCard({
      gameCardId: 'denji-base',
      name: 'SampleAT',
      cardsUnder: [pochita, otherUnderCard],
    });
    const raidCard = createTestCard({
      gameCardId: 'chainsaw-man-raid',
      name: 'SampleAI',
    });

    const raidedCard = applyRaid(raidCard, baseCard);

    expect(raidedCard.cardsUnder?.map((card) => card.gameCardId)).toEqual([
      'denji-base',
      'pochita-under-base',
      'other-under-base',
    ]);
    expect(raidedCard.cardsUnder?.[0]).toMatchObject({
      gameCardId: 'denji-base',
      visibility: 'public',
      cardsUnder: [],
    });
    expect(raidedCard.cardsUnder?.slice(1).map((card) => card.visibility)).toEqual([
      'private',
      'private',
    ]);
  });

  it('delegates to applySteppedRaid when targetCard is already raided', () => {
    const simonBase = createTestCard({
      gameCardId: 'simon-base',
      name: 'SampleEK',
      visibility: 'public',
    });
    const lagannRaid = createTestCard({
      gameCardId: 'lagann-raid',
      name: 'SampleBF',
      isRaided: true,
      raidedCard: 'simon-base',
      cardsUnder: [simonBase],
    });
    const gurrenLagannRaid = createTestCard({
      gameCardId: 'gl-raid',
      name: 'SampleBE SampleBF',
    });

    const result = applyRaid(gurrenLagannRaid, lagannRaid);

    expect(result.isRaided).toBe(true);
    expect(result.raidedCard).toBe('simon-base');
    expect(result.cardsUnder?.map((c) => c.gameCardId)).toEqual(['lagann-raid', 'simon-base']);
    // SampleBF becomes face-down (private)
    expect(result.cardsUnder?.[0]).toMatchObject({
      gameCardId: 'lagann-raid',
      visibility: 'private',
      cardsUnder: [],
    });
    // SampleEK remains face-up (public)
    expect(result.cardsUnder?.[1]).toMatchObject({
      gameCardId: 'simon-base',
      visibility: 'public',
      cardsUnder: [],
    });
  });

  it('applySteppedRaid stacks multiple levels correctly', () => {
    const simon = createTestCard({ gameCardId: 'simon', name: 'SampleEK', visibility: 'public' });
    const lagann = createTestCard({ gameCardId: 'lagann', name: 'SampleBF', visibility: 'private' });
    const gurrenLagann = createTestCard({
      gameCardId: 'gl',
      name: 'SampleBE SampleBF',
      isRaided: true,
      raidedCard: 'simon',
      cardsUnder: [lagann, simon],
    });
    const arcGurrenLagann = createTestCard({
      gameCardId: 'arc-gl',
      name: 'Arc SampleBE SampleBF',
    });

    const result = applySteppedRaid(arcGurrenLagann, gurrenLagann);

    expect(result.isRaided).toBe(true);
    expect(result.raidedCard).toBe('simon');
    expect(result.cardsUnder?.map((c) => c.gameCardId)).toEqual(['gl', 'lagann', 'simon']);
    expect(result.cardsUnder?.[0].visibility).toBe('private');
    expect(result.cardsUnder?.[1].visibility).toBe('private');
    expect(result.cardsUnder?.[2].visibility).toBe('public');
  });
});

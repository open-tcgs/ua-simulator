import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { directRaidBaseRestrictionHandler } from './directRaidBaseRestriction';

describe('directRaidBaseRestriction', () => {
  it('matches affinity and numeric criteria together on the linked card', () => {
    const base = createTestCard({
      gameCardId: 'base',
      affinities: '[Land], [Sea]',
      requiredEnergy: 3,
    });
    const top = createTestCard({
      gameCardId: 'top',
      isRaided: true,
      raidedCard: 'base',
      cardsUnder: [base],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [top] }) });
    for (const [affinity, energyMin, expected] of [
      ['Sea', 3, true],
      ['Sea', 4, false],
      ['Air', 3, false],
    ] as const) {
      expect(
        directRaidBaseRestrictionHandler(
          G,
          { type: 'directRaidBaseRestriction', restrictions: { affinity, energyMin } },
          'top',
          '0',
        ),
      ).toBe(expected);
    }
  });

  it('uses pre-Raid BP only for the card whose Raid just completed', () => {
    const base = createTestCard({ gameCardId: 'base', power: 2000 });
    const top = createTestCard({
      gameCardId: 'top',
      isRaided: true,
      raidedCard: 'base',
      cardsUnder: [base],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [top] }) });
    const condition = { type: 'directRaidBaseRestriction' as const, restrictions: { bpMin: 4000 } };

    expect(
      directRaidBaseRestrictionHandler(G, condition, 'top', '0', {
        playerId: '0',
        completedRaidCardId: 'top',
        raidBasePower: 4000,
      }),
    ).toBe(true);
    expect(
      directRaidBaseRestrictionHandler(G, condition, 'top', '0', {
        playerId: '0',
        completedRaidCardId: 'other',
        raidBasePower: 4000,
      }),
    ).toBe(false);
  });
  it('checks only the direct base named by raidedCard', () => {
    const directBase = createTestCard({ gameCardId: 'direct-base', requiredEnergy: 3 });
    const deeperCard = createTestCard({ gameCardId: 'deeper-card', requiredEnergy: 5 });
    const raidTop = createTestCard({
      gameCardId: 'raid-top',
      isRaided: true,
      raidedCard: directBase.gameCardId,
      cardsUnder: [directBase, deeperCard],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [raidTop] }) });

    expect(
      directRaidBaseRestrictionHandler(
        G,
        { type: 'directRaidBaseRestriction', restrictions: { energyMin: 4 } },
        raidTop.gameCardId,
        '0',
      ),
    ).toBe(false);
  });

  it('matches a qualifying direct base and fails closed for malformed stacks', () => {
    const directBase = createTestCard({ gameCardId: 'direct-base', requiredEnergy: 4 });
    const raidTop = createTestCard({
      gameCardId: 'raid-top',
      isRaided: true,
      raidedCard: directBase.gameCardId,
      cardsUnder: [directBase],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [raidTop] }) });
    const condition = {
      type: 'directRaidBaseRestriction' as const,
      restrictions: { energyMin: 4 },
    };

    expect(directRaidBaseRestrictionHandler(G, condition, raidTop.gameCardId, '0')).toBe(true);
    raidTop.raidedCard = 'missing-base';
    expect(directRaidBaseRestrictionHandler(G, condition, raidTop.gameCardId, '0')).toBe(false);

    const deeperRaidBase = createTestCard({ gameCardId: 'deeper-raid-base', requiredEnergy: 4 });
    raidTop.cardsUnder = [directBase, deeperRaidBase];
    raidTop.raidedCard = deeperRaidBase.gameCardId;
    expect(directRaidBaseRestrictionHandler(G, condition, raidTop.gameCardId, '0')).toBe(false);
  });
});

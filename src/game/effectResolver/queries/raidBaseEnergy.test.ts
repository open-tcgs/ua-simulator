import { embeddedTestCard } from '../../test/factories';
import { describe, expect, it } from 'vitest';
import { createTestApCard, createTestCard, createTestGameState } from '../../test/factories';
import { getEffectivePlayCost } from './getEffectivePlayCost';
import { getEffectiveRequiredEnergy } from './getEffectiveRequiredEnergy';
import { canPlayCard } from './canPlayCard';
import { ReduceRequiredEnergyActionSchema } from '../../../types/actions/reduceRequiredEnergy';
import { getMinimumRaidRequiredEnergy } from './getMinimumRaidRequiredEnergy';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import { settlePendingPlayCardCost } from '../logic/settlePendingPlayCardCost';
import { runPreValidation } from '../logic/triggerAbility/preValidation';
import { orchestrateRaidTarget } from '../logic/abilityMoves/raid/orchestrateRaidTarget';

function scenario() {
  const G = createTestGameState();
  const titan = createTestCard({
    gameCardId: 'titan',
    name: 'SampleAN',
    requiredEnergy: 9,
    raidTargets: ['SampleAD'],
    keywords: { raid: { name: 'raid', value: 1 } },
  });
  const base = createTestCard({
    gameCardId: 'base',
    name: 'SampleAD',
    abilities: [
      {
        id: 'base-discount',
        timing: 'continuous',
        actions: [
          {
            type: 'reduceRequiredEnergy',
            amount: 2,
            appliesTo: ['raid'],
            raidBase: 'self',
            restrictions: { name: 'SampleAN' },
          },
        ],
      },
    ],
  });
  const other = createTestCard({ ...base, gameCardId: 'other', abilities: [] });
  G.playerField.frontLine = [base, other];
  G.playerField.hand = [titan];
  G.playerField.energyLine = [
    createTestCard({ gameCardId: 'energy-a', energyGeneration: 4 }),
    createTestCard({ gameCardId: 'energy-b', energyGeneration: 3 }),
  ];
  G.playerField.energyAvailable = 7;
  G.playerField.apAvailable = 1;
  return { G, titan, base, other };
}

describe('selected Raid base energy', () => {
  it('keeps ordinary play available when an effect offers ordinary play or Raid', () => {
    const { G, titan, base } = scenario();
    titan.requiredEnergy = 1;
    G.playerField.frontLine = [];
    expect(
      getValidTargetsForAction(
        G,
        {
          type: 'playCard',
          target: 'choice',
          raid: true,
          paySelectedCardCost: true,
          restrictions: { zones: ['hand'] },
        },
        '0',
        base.gameCardId,
      ),
    ).toContain(titan.gameCardId);
  });

  it('previews Raid-trigger energy without combining alternative bases', () => {
    const { G, titan, base, other } = scenario();
    other.abilities = base.abilities;
    expect(getMinimumRaidRequiredEnergy(G, titan, '0')).toBe(7);
    expect(
      runPreValidation(
        G,
        titan,
        {
          id: 'trigger-raid',
          timing: 'onTrigger',
          triggerType: 'raid',
          actions: [
            {
              type: 'raid',
              target: 'choice',
              restrictions: {
                zones: ['frontLine', 'energyLine'],
                matchesRaidSource: true,
              },
            },
          ],
        },
        '0',
        'onTrigger',
      ),
    ).toEqual({ valid: true });
  });

  it('offers paid effect-Raid cards only when the captured base can afford them', () => {
    const { G, titan, base, other } = scenario();
    const action = {
      type: 'playCard' as const,
      target: 'choice' as const,
      raid: true,
      raidOptions: { baseTarget: 'self' as const },
      paySelectedCardCost: true,
      restrictions: { zones: ['hand' as const] },
    };
    expect(getValidTargetsForAction(G, action, '0', base.gameCardId)).toContain(titan.gameCardId);
    expect(getValidTargetsForAction(G, action, '0', other.gameCardId)).not.toContain(
      titan.gameCardId,
    );
  });

  it('settles paid effect-Raid costs using the chosen base and Raid AP discounts', () => {
    const { G, titan, base } = scenario();
    G.pendingPlayCard = {
      cardId: titan.gameCardId,
      resting: false,
      playerId: '0',
      fromZone: 'hand',
      isRaid: true,
      paySelectedCardCost: true,
    };
    G.fieldEffects.push({
      type: 'playCostReduction',
      restrictions: {},
      reduction: { ap: 1 },
      appliesTo: ['raid'],
      useLimit: 1,
      playerId: '0',
      sourceCardId: base.gameCardId,
      duration: 'turn',
    });
    expect(settlePendingPlayCardCost(G, '0', base.gameCardId)).toBe(true);
    expect(G.playerField.apAvailable).toBe(1);
    expect(G.fieldEffects).toHaveLength(0);
    const resumed: typeof G = JSON.parse(JSON.stringify(G));
    expect(settlePendingPlayCardCost(resumed, '0', base.gameCardId)).toBe(true);
    expect(resumed.playerField.apAvailable).toBe(1);
    expect(resumed.fieldEffects).toHaveLength(0);
  });

  it('commits paid Raid placement using the energy discount from the chosen base', () => {
    const { G, titan, base } = scenario();
    G.playerField.apLine = [createTestApCard()];
    G.pendingPlayCard = {
      cardId: titan.gameCardId,
      resting: false,
      playerId: '0',
      fromZone: 'hand',
      isRaid: true,
      paySelectedCardCost: true,
    };

    expect(orchestrateRaidTarget(G, '0', base.gameCardId, '0')).not.toBe('INVALID_MOVE');
    expect(G.playerField.frontLine[0].raidedCard).toBe(base.gameCardId);
    expect(G.playerField.apAvailable).toBe(0);
    expect(G.turnHistory.events.find((event) => event.type === 'playedCard')).toMatchObject({
      cardId: titan.gameCardId,
      apCostPaid: 1,
    });
  });

  it('validates the explicit self-base contract', () => {
    expect(
      ReduceRequiredEnergyActionSchema.safeParse({
        type: 'reduceRequiredEnergy',
        amount: 2,
        appliesTo: ['raid'],
        raidBase: 'self',
      }).success,
    ).toBe(true);
    expect(
      ReduceRequiredEnergyActionSchema.safeParse({
        type: 'reduceRequiredEnergy',
        raidBase: 'any',
      }).success,
    ).toBe(false);
  });

  it('parses self Raid-only predicates and rejects ambiguous scopes', () => {
    const action = {
      type: 'reduceRequiredEnergy',
      target: 'self',
      appliesTo: ['raid'],
      amount: 2,
      raidBaseRestrictions: { affinity: 'Land' },
    };
    expect(ReduceRequiredEnergyActionSchema.parse(action)).toEqual(action);
    for (const invalid of [
      { target: 'all' },
      { appliesTo: ['play', 'raid'] },
      { raidBase: 'self' },
      { raidBaseRestrictions: {} },
      { raidBaseRestrictions: { name: 'SampleBA' } },
    ]) {
      expect(ReduceRequiredEnergyActionSchema.safeParse({ ...action, ...invalid }).success).toBe(
        false,
      );
    }
  });

  it('requires a chosen base currently on the payer’s field', () => {
    const { G, titan, base, other } = scenario();
    titan.abilities = [
      {
        id: 'self-discount',
        timing: 'continuous',
        actions: [
          {
            type: 'reduceRequiredEnergy',
            target: 'self',
            appliesTo: ['raid'],
            amount: 2,
            raidBaseRestrictions: { affinity: 'Land' },
          },
        ],
      },
    ];
    base.abilities = [];
    base.affinities = 'Land';
    expect(getEffectiveRequiredEnergy(G, titan, '0', '0', 'raid')).toBe(9);
    expect(getEffectiveRequiredEnergy(G, titan, '0', '0', 'raid', base.gameCardId)).toBe(7);
    G.playerField.frontLine = [other];
    G.playerTwoField.frontLine = [base];
    expect(getEffectiveRequiredEnergy(G, titan, '0', '0', 'raid', base.gameCardId)).toBe(9);
    G.playerTwoField.frontLine = [];
    other.cardsUnder = [base];
    expect(getEffectiveRequiredEnergy(G, titan, '0', '0', 'raid', base.gameCardId)).toBe(9);
  });

  it('forwards Raid scope and applies only the selected base reduction', () => {
    const { G, titan, base, other } = scenario();
    expect(getEffectivePlayCost(G, titan, '0', 'hand', 'raid', base.gameCardId).energyCost).toBe(7);
    expect(getEffectivePlayCost(G, titan, '0', 'hand', 'raid', other.gameCardId).energyCost).toBe(
      9,
    );
    expect(getEffectivePlayCost(G, titan, '0', 'hand', 'raid').energyCost).toBe(9);
    expect(getEffectivePlayCost(G, titan, '0', 'hand', 'play', base.gameCardId).energyCost).toBe(9);
    expect(getEffectiveRequiredEnergy(G, titan, '0', '0', 'raid', base.gameCardId)).toBe(7);
  });

  it('does not stack discounts from alternative bases', () => {
    const { G, titan, base, other } = scenario();
    other.abilities = base.abilities;
    expect(getEffectivePlayCost(G, titan, '0', 'hand', 'raid', base.gameCardId).energyCost).toBe(7);
    G.playerField.energyAvailable = 5;
    embeddedTestCard(G.playerField.energyLine[0]).energyGeneration = 2;
    expect(canPlayCard(G, G.playerField, titan, '0', { playAsRaid: true })).toBe(false);
  });

  it('previews bases individually and validates exact-base affordability', () => {
    const { G, titan, base, other } = scenario();
    expect(canPlayCard(G, G.playerField, titan, '0', { playAsRaid: true })).toBe(true);
    expect(
      canPlayCard(G, G.playerField, titan, '0', {
        playAsRaid: true,
        raidBaseCardId: other.gameCardId,
      }),
    ).toBe(false);
    expect(
      canPlayCard(G, G.playerField, titan, '0', {
        playAsRaid: true,
        raidBaseCardId: base.gameCardId,
      }),
    ).toBe(true);
    expect(canPlayCard(G, G.playerField, titan, '0')).toBe(false);
  });

  it.each(['sidelined', 'opponent', 'suppressed', 'timing-suppressed', 'wrong-name'])(
    'does not use an ineligible provider: %s',
    (mode) => {
      const { G, titan, base } = scenario();
      if (mode === 'sidelined') {
        G.playerField.frontLine = [];
        G.playerField.sidelined = [base];
      } else if (mode === 'opponent') {
        G.playerField.frontLine = [];
        G.playerTwoField.frontLine = [base];
      } else if (mode === 'suppressed') base.abilitiesSuppressed = true;
      else if (mode === 'timing-suppressed') base.suppressedTimings = ['continuous'];
      else titan.name = 'Other Titan';
      expect(getEffectivePlayCost(G, titan, '0', 'hand', 'raid', base.gameCardId).energyCost).toBe(
        9,
      );
    },
  );

  it('preserves general Raid auras without selected-base requirements', () => {
    const { G, titan, base } = scenario();
    base.abilities = [
      {
        id: 'generic',
        timing: 'continuous',
        actions: [{ type: 'reduceRequiredEnergy', amount: 2, appliesTo: ['raid'] }],
      },
    ];
    expect(getEffectivePlayCost(G, titan, '0', 'hand', 'raid').energyCost).toBe(7);
    expect(getEffectivePlayCost(G, titan, '0', 'hand').energyCost).toBe(9);
  });

  it('honors conditions on base discount actions', () => {
    const { G, titan, base } = scenario();
    base.abilities[0].actions[0].conditions = [{ type: 'never' }];
    expect(getEffectivePlayCost(G, titan, '0', 'hand', 'raid', base.gameCardId).energyCost).toBe(9);
  });
});

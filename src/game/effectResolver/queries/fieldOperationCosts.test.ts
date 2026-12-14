import { describe, expect, it } from 'vitest';
import { createApLine, createTestCard, createTestGameState } from '../../test/factories';
import type { ProtectionRule } from '../../../types/rules/protection';
import type { AbilityCost } from '../../../types/abilities/cost/schema';
import { canPayFieldOperationCost } from './canPayFieldOperationCost';
import { canAffordCost } from './canAffordCost';
import { getValidRestCostTargets } from './restTargetCost';
import { getValidSidelineTargetCostCards } from './targetedCost';
import { payCost } from '../mutators/payCost';

const restBlock: ProtectionRule = {
  actions: ['switchState'],
  targetState: 'resting',
  sourceOwner: 'self',
  enforcement: { mode: 'block' },
};

const sidelineBlock: ProtectionRule = {
  actions: ['moveToZone'],
  sourceOwner: 'self',
  enforcement: { mode: 'block' },
};

function protectedCard(id: string, rule: ProtectionRule = restBlock) {
  return createTestCard({
    gameCardId: id,
    name: id,
    restForDuration: 0,
    abilities: [{ id: `${id}-protection`, timing: 'continuous', protection: [rule], actions: [] }],
  });
}

function scenario() {
  const G = createTestGameState();
  const source = createTestCard({ gameCardId: 'source', restForDuration: 0 });
  const protectedTarget = protectedCard('protected');
  const alternative = createTestCard({
    gameCardId: 'alternative',
    name: 'alternative',
    restForDuration: 0,
  });
  G.playerField.frontLine = [source, protectedTarget, alternative];
  G.playerField.apAvailable = 2;
  G.playerField.apLine = createApLine(2);
  return { G, source, protectedTarget, alternative };
}

describe('field-operation rest cost preflight', () => {
  it('rejects protected self-rest before AP, rest state or history changes', () => {
    const { G } = scenario();
    const source = protectedCard('protected-source');
    G.playerField.frontLine = [source];
    const before = structuredClone(G);
    expect(canAffordCost(G, { ap: 1, resting: true }, source.gameCardId, '0')).toBe(false);
    expect(payCost(G, { ap: 1, resting: true }, source.gameCardId, '0')).toBe(false);
    expect(G).toEqual(before);
  });

  it.each([
    { actions: ['choose'], sourceOwner: 'self', enforcement: { mode: 'block' } },
    { actions: ['all'], sourceOwner: 'self', enforcement: { mode: 'tax', cost: { ap: 99 } } },
  ] satisfies ProtectionRule[])(
    'ignores choose/tax protection for an actual rest payment: %#',
    (rule) => {
      const { G, source } = scenario();
      const target = protectedCard('choose-or-tax', rule);
      G.playerField.frontLine.push(target);
      const before = structuredClone(G);
      expect(canPayFieldOperationCost(G, 'rest', target, '0', source.gameCardId)).toBe(true);
      expect(G).toEqual(before);
    },
  );

  it('filters protected targets and rejects a forged payment atomically while accepting a legal alternative', () => {
    const { G, source, protectedTarget, alternative } = scenario();
    const cost: AbilityCost = {
      ap: 1,
      resting: true,
      restTarget: { restrictions: { zones: ['frontLine'] } },
    };
    expect(getValidRestCostTargets(G, G.playerField, cost, source.gameCardId)).toEqual([
      alternative.gameCardId,
    ]);
    const before = structuredClone(G);
    expect(payCost(G, cost, source.gameCardId, '0', protectedTarget.gameCardId)).toBe(false);
    expect(G).toEqual(before);
    expect(payCost(G, cost, source.gameCardId, '0', alternative.gameCardId)).toBe(true);
    expect(G.playerField.apAvailable).toBe(1);
    expect(source.restForDuration).toBe(1);
    expect(alternative.restForDuration).toBe(1);
    expect(protectedTarget.restForDuration).toBe(0);
  });

  it('preflights every group before the first selected payment or AP mutates', () => {
    const { G, source, alternative, protectedTarget } = scenario();
    const cost: AbilityCost = {
      ap: 1,
      restTarget: {
        targetGroups: [
          { restrictions: { name: alternative.name } },
          { restrictions: { name: protectedTarget.name } },
        ],
      },
    };
    const before = structuredClone(G);
    expect(canAffordCost(G, cost, source.gameCardId, '0')).toBe(false);
    expect(
      payCost(G, cost, source.gameCardId, '0', [
        alternative.gameCardId,
        protectedTarget.gameCardId,
      ]),
    ).toBe(false);
    expect(G).toEqual(before);
  });

  it('revalidates protection added after the target list was offered', () => {
    const { G, source, alternative } = scenario();
    const cost: AbilityCost = { ap: 1, restTarget: { restrictions: { name: alternative.name } } };
    expect(getValidRestCostTargets(G, G.playerField, cost, source.gameCardId)).toEqual([
      alternative.gameCardId,
    ]);
    alternative.abilities = protectedCard(alternative.gameCardId).abilities;
    const before = structuredClone(G);
    expect(payCost(G, cost, source.gameCardId, '0', alternative.gameCardId)).toBe(false);
    expect(G).toEqual(before);
  });

  it('uses the explicit payment source rather than an unrelated active resolver source', () => {
    const { G, source, protectedTarget } = scenario();
    protectedTarget.abilities = protectedCard(protectedTarget.gameCardId, {
      ...restBlock,
      sources: ['character'],
    }).abilities;
    const event = createTestCard({ gameCardId: 'event-source', type: 'event' });
    G.playerField.hand = [event];
    G.activeResolution = { sourceCardId: event.gameCardId, playerId: '0' };
    expect(canPayFieldOperationCost(G, 'rest', protectedTarget, '0', source.gameCardId)).toBe(
      false,
    );
    expect(canPayFieldOperationCost(G, 'rest', protectedTarget, '0', event.gameCardId)).toBe(true);
    expect(canPayFieldOperationCost(G, 'rest', protectedTarget, '1', event.gameCardId)).toBe(false);
  });

  it('does not partially pay an unconfirmed grouped rest selection', () => {
    const { G, source, alternative } = scenario();
    const cost: AbilityCost = {
      ap: 1,
      restTarget: { targetGroups: [{ restrictions: { name: alternative.name } }] },
    };
    expect(canAffordCost(G, cost, source.gameCardId, '0')).toBe(true);
    const before = structuredClone(G);
    expect(payCost(G, cost, source.gameCardId, '0')).toBe(false);
    expect(G).toEqual(before);
  });
});

describe('field-operation sideline cost preflight', () => {
  it('rejects protected sidelineSelf before AP, movement, or usage changes', () => {
    const G = createTestGameState();
    const source = protectedCard('protected-source', sidelineBlock);
    G.playerField.frontLine = [source];
    G.playerField.apAvailable = 1;
    G.playerField.apLine = createApLine(1);
    const before = structuredClone(G);

    expect(canPayFieldOperationCost(G, 'sideline', source, '0', source.gameCardId)).toBe(false);
    expect(payCost(G, { ap: 1, sidelineSelf: true }, source.gameCardId, '0')).toBe(false);
    expect(G).toEqual(before);
  });

  it('filters protected sidelineTarget candidates while preserving legal alternatives', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source' });
    const blocked = protectedCard('blocked', sidelineBlock);
    blocked.affinities = 'Target';
    const legal = createTestCard({ gameCardId: 'legal', affinities: 'Target' });
    G.playerField.frontLine = [source, blocked, legal];
    const cost: AbilityCost = {
      sidelineTarget: {
        count: 1,
        restrictions: { zones: ['frontLine'], affinity: 'Target' },
      },
    };

    expect(getValidSidelineTargetCostCards(G, G.playerField, cost, source.gameCardId)).toEqual([
      legal,
    ]);
    expect(payCost(G, cost, source.gameCardId, '0', blocked.gameCardId)).toBe(false);
    expect(payCost(G, cost, source.gameCardId, '0', legal.gameCardId)).toBe(true);
    expect(G.playerField.sidelined).toContain(legal);
    expect(G.playerField.frontLine).toContain(blocked);
  });

  it('ignores choose-only protection for sideline payment legality', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source' });
    const target = protectedCard('choose-only', {
      actions: ['choose'],
      sourceOwner: 'self',
      enforcement: { mode: 'block' },
    });
    G.playerField.frontLine = [source, target];
    expect(canPayFieldOperationCost(G, 'sideline', target, '0', source.gameCardId)).toBe(true);
  });

  it('rejects direct sideline protection independently of moveToZone protection', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source' });
    const target = protectedCard('direct-sideline', {
      actions: ['sideline'],
      sourceOwner: 'self',
      enforcement: { mode: 'block' },
    });
    G.playerField.frontLine = [source, target];
    expect(canPayFieldOperationCost(G, 'sideline', target, '0', source.gameCardId)).toBe(false);
  });

  it('allows combined self and target sideline costs when a distinct legal target exists', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source', affinities: 'Source' });
    const target = createTestCard({ gameCardId: 'target', affinities: 'Target' });
    G.playerField.frontLine = [source, target];
    const cost: AbilityCost = {
      sidelineSelf: true,
      sidelineTarget: { count: 1, restrictions: { affinity: 'Target' } },
    };
    expect(payCost(G, cost, source.gameCardId, '0', target.gameCardId)).toBe(true);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['source', 'target']);
  });

  it('rejects combined self and target sideline costs when only the source can match', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source', affinities: 'Target' });
    G.playerField.frontLine = [source];
    G.playerField.apAvailable = 1;
    G.playerField.apLine = createApLine(1);
    const cost: AbilityCost = {
      ap: 1,
      sidelineSelf: true,
      sidelineTarget: { count: 1, restrictions: { affinity: 'Target' } },
    };
    const before = structuredClone(G);
    expect(payCost(G, cost, source.gameCardId, '0')).toBe(false);
    expect(G).toEqual(before);
  });
});

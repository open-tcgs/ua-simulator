import { describe, expect, it } from 'vitest';
import { createApLine, createTestCard, createTestGameState } from '../test/factories';
import type { AbilityCost } from '../../types/abilities/cost/schema';
import { payCost } from './mutators/payCost';
import { canAffordCost } from './queries/canAffordCost';
import { getValidSidelineTargetCostCards } from './queries/targetedCost';

function setup() {
  const G = createTestGameState();
  const source = createTestCard({ gameCardId: 'payer', restForDuration: 0 });
  G.playerField.frontLine = [source];
  G.playerField.apAvailable = 1;
  G.playerField.apLine = createApLine(1);
  return { G, source };
}

const targetCost: AbilityCost = {
  ap: 1,
  sidelineTarget: { count: 1, restrictions: { affinity: 'Payment' } },
};

describe('complete sideline cost payment', () => {
  it('preserves sideline-self payments from the paying owner hand', () => {
    const { G, source } = setup();
    G.playerField.frontLine = [];
    G.playerField.hand = [source];
    expect(payCost(G, { sidelineSelf: true }, source.gameCardId, '0')).toBe(true);
    expect(G.playerField.hand).toHaveLength(0);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toContain(source.gameCardId);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'sidelined',
        cardId: source.gameCardId,
        zoneChangeCause: expect.objectContaining({
          category: 'cost',
          sourceCardId: source.gameCardId,
        }),
      }),
    );
  });

  it('cannot discard an opponent hand card as a sideline-self payment', () => {
    const { G, source } = setup();
    G.playerField.frontLine = [];
    G.playerField.hand = [source];
    const before = structuredClone(G);
    expect(payCost(G, { sidelineSelf: true }, source.gameCardId, '1')).toBe(false);
    expect(G).toEqual(before);
  });

  it('reserves an automatic target before resting changes its selection attributes', () => {
    const { G, source } = setup();
    const cost: AbilityCost = {
      resting: true,
      sidelineTarget: {
        count: 1,
        restrictions: { zones: ['frontLine'], isResting: false },
      },
    };
    expect(payCost(G, cost, source.gameCardId, '0')).toBe(true);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toContain(source.gameCardId);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'sidelined',
        cardId: source.gameCardId,
        zoneChangeCause: expect.objectContaining({
          category: 'cost',
          sourceCardId: source.gameCardId,
        }),
      }),
    );
  });

  it('rejects an insufficient legal group before AP or source rest changes', () => {
    const { G, source } = setup();
    const legal = createTestCard({ gameCardId: 'legal', affinities: 'Payment' });
    G.playerField.frontLine.push(legal);
    const cost: AbilityCost = {
      ...targetCost,
      resting: true,
      sidelineTarget: { count: 2, restrictions: { affinity: 'Payment' } },
    };
    const before = structuredClone(G);
    expect(payCost(G, cost, source.gameCardId, '0')).toBe(false);
    expect(G).toEqual(before);
  });

  it('rejects duplicate selected IDs before paying a multi-target cost', () => {
    const { G, source } = setup();
    const first = createTestCard({ gameCardId: 'first', affinities: 'Payment' });
    const second = createTestCard({ gameCardId: 'second', affinities: 'Payment' });
    G.playerField.frontLine.push(first, second);
    const cost: AbilityCost = {
      ...targetCost,
      sidelineTarget: { count: 2, restrictions: { affinity: 'Payment' } },
    };
    const before = structuredClone(G);
    expect(payCost(G, cost, source.gameCardId, '0', ['first', 'first'])).toBe(false);
    expect(G).toEqual(before);
  });

  it('rejects a payment whose protection changed after candidates were queried', () => {
    const { G, source } = setup();
    const target = createTestCard({ gameCardId: 'target', affinities: 'Payment' });
    G.playerField.frontLine.push(target);
    expect(
      getValidSidelineTargetCostCards(G, G.playerField, targetCost, source.gameCardId),
    ).toEqual([target]);
    target.abilities.push({
      id: 'late-protection',
      timing: 'continuous',
      protection: [{ actions: ['sideline'], sourceOwner: 'any', enforcement: { mode: 'block' } }],
      actions: [],
    });
    const before = structuredClone(G);
    expect(payCost(G, targetCost, source.gameCardId, '0', target.gameCardId)).toBe(false);
    expect(G).toEqual(before);
  });

  it('does not finish payment when an earlier committed component activates sideline protection', () => {
    const { G, source } = setup();
    const target = createTestCard({
      gameCardId: 'conditional-target',
      affinities: 'Payment',
      abilities: [
        {
          id: 'sideline-threshold-protection',
          timing: 'continuous',
          conditions: [{ type: 'sidelineCount', operator: '>=', value: 1 }],
          protection: [
            { actions: ['sideline'], sourceOwner: 'any', enforcement: { mode: 'block' } },
          ],
          actions: [],
        },
      ],
    });
    G.playerField.frontLine.push(target);
    const cost: AbilityCost = { ...targetCost, sidelineSelf: true };
    expect(canAffordCost(G, cost, source.gameCardId, '0', target.gameCardId)).toBe(true);
    expect(payCost(G, cost, source.gameCardId, '0', target.gameCardId)).toBe(false);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toContain(source.gameCardId);
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toContain(target.gameCardId);
    expect(
      G.turnHistory.events.some(
        (event) => event.type === 'sidelined' && event.cardId === target.gameCardId,
      ),
    ).toBe(false);
  });

  it('pays sideline costs through choose protection and targeting taxes without paying those taxes', () => {
    const { G, source } = setup();
    const target = createTestCard({
      gameCardId: 'choose-tax-target',
      affinities: 'Payment',
      abilities: [
        {
          id: 'choose-and-tax',
          timing: 'continuous',
          protection: [
            { actions: ['choose'], sourceOwner: 'any', enforcement: { mode: 'block' } },
            {
              actions: ['sideline'],
              sourceOwner: 'any',
              enforcement: { mode: 'tax', cost: { ap: 99 } },
            },
          ],
          actions: [],
        },
      ],
    });
    G.playerField.frontLine.push(target);
    expect(payCost(G, targetCost, source.gameCardId, '0', target.gameCardId)).toBe(true);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toContain(target.gameCardId);
    expect(G.playerField.apAvailable).toBe(0);
  });

  it('preserves ordinary sideline-to-removal payments without requiring a new sideline event', () => {
    const { G, source } = setup();
    const target = createTestCard({ gameCardId: 'removal-payment', affinities: 'Payment' });
    G.playerField.sidelined = [target];
    const cost: AbilityCost = {
      ap: 1,
      removeFromSidelineToRemoval: { count: 1, restrictions: { affinity: 'Payment' } },
    };
    expect(payCost(G, cost, source.gameCardId, '0', target.gameCardId)).toBe(true);
    expect(G.playerField.removal.map((card) => card.gameCardId)).toContain(target.gameCardId);
    expect(
      G.turnHistory.events.some(
        (event) => event.type === 'sidelined' && event.cardId === target.gameCardId,
      ),
    ).toBe(false);
  });
});

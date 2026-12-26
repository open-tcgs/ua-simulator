import { expect, it } from 'vitest';
import { consumeQuotedPlayCostReductions } from '../effectResolver/mutators/consumePlayCostReductions';
import { quotePlayCost } from '../effectResolver/queries/getEffectivePlayCost';
import type { PlayCostReductionEffect } from '../effectResolver/queries/matchesPlayCostReduction';
import { createTestCard, createTestGameState } from '../test/factories';

it('remembers printed energy independently per provider and ignores quotes outside hand', () => {
  const G = createTestGameState();
  const first: PlayCostReductionEffect = {
    ...discount(1),
    useLimit: undefined,
    useLimitPer: 'requiredEnergy',
    usedRequiredEnergy: [],
    reduction: { ap: 1, energy: 2 },
  };
  const second: PlayCostReductionEffect = {
    ...first,
    sourceCardId: 'later',
    usedRequiredEnergy: [],
  };
  G.fieldEffects = [first];
  const card = createTestCard({ gameCardId: 'a', requiredEnergy: 13, apCost: 2 });
  const quote = quotePlayCost(G, card, '0', 'hand');
  expect(quote.cost).toMatchObject({ apCost: 1, energyCost: 11 });
  expect(quotePlayCost(G, card, '0', 'sidelined').cost.apCost).toBe(2);
  expect(first.usedRequiredEnergy).toEqual([]);
  G.fieldEffects.push(second);
  consumeQuotedPlayCostReductions(G, quote);
  expect(first.usedRequiredEnergy).toEqual([13]);
  expect(second.usedRequiredEnergy).toEqual([]);
  expect(quotePlayCost(G, card, '0', 'hand').effects).toEqual([second]);
  expect(
    quotePlayCost(G, createTestCard({ gameCardId: 'b', requiredEnergy: 11 }), '0', 'hand').effects,
  ).toEqual([first, second]);
});

function discount(useLimit: number): PlayCostReductionEffect {
  return {
    type: 'playCostReduction',
    playerId: '0',
    sourceCardId: 'discount-source',
    duration: 'turn',
    reduction: { ap: 1 },
    restrictions: { zones: ['hand'] },
    useLimit,
  };
}

it('quotes stacked record identities without spending them during preview', () => {
  const G = createTestGameState();
  const card = createTestCard({ gameCardId: 'incoming', apCost: 1 });
  G.playerField.hand = [card];
  const first = discount(2);
  const second = discount(1);
  G.fieldEffects = [first, second];

  const quote = quotePlayCost(G, card, '0', 'hand');
  expect(quote.cost.apCost).toBe(0);
  expect(quote.effects[0]).toBe(first);
  expect(quote.effects[1]).toBe(second);
  expect([first.useLimit, second.useLimit]).toEqual([2, 1]);

  const later = discount(1);
  G.fieldEffects.push(later);
  consumeQuotedPlayCostReductions(G, quote);
  expect(G.fieldEffects).toEqual([first, later]);
  expect([first.useLimit, later.useLimit]).toEqual([1, 1]);
});

it('spends a quoted self-sourced discount when a scoped grant qualifies the play', () => {
  const G = createTestGameState();
  const card = createTestCard({
    gameCardId: 'incoming',
    name: 'Observer',
    type: 'character',
    apCost: 1,
  });
  G.playerField.hand = [card];
  const effect: PlayCostReductionEffect = {
    ...discount(1),
    sourceCardId: card.gameCardId,
    restrictions: { type: 'event', zones: ['hand'] },
  };
  G.fieldEffects = [effect];
  expect(quotePlayCost(G, card, '0', 'hand').effects).toEqual([]);
  G.fieldEffects.push({
    type: 'effectiveCardType',
    effectiveType: 'event',
    targetZones: ['hand'],
    restrictions: { type: 'character' },
    abilitySourceRestrictions: { name: 'Observer' },
    sourceCardId: 'provider',
    playerId: '0',
    duration: 'turn',
  });
  const quote = quotePlayCost(G, card, '0', 'hand');
  expect(quote.cost.apCost).toBe(0);
  expect(quote.effects).toEqual([effect]);
  consumeQuotedPlayCostReductions(G, quote);
  expect(G.fieldEffects).not.toContain(effect);
});

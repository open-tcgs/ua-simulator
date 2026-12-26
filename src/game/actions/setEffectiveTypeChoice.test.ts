import { expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../test/factories';
import { playedThisTurnHandler } from '../effectResolver/conditions/historyCheck/handlers';
import { matchesRestrictions } from '../effectResolver/queries/matchesRestrictions';
import { quotePlayCost } from '../effectResolver/queries/getEffectivePlayCost';
import { consumeQuotedPlayCostReductions } from '../effectResolver/mutators/consumePlayCostReductions';
import { setEffectiveTypeChoiceHandler } from './setEffectiveTypeChoice';
import type { EffectiveTypeUse } from '../../types/actions/effectiveTypeChoice';
import { AddEffectiveTypeActionSchema } from '../../types/actions/addEffectiveType';

const grant = AddEffectiveTypeActionSchema.parse({
  type: 'addEffectiveType',
  choiceKey: 'substitute',
  effectiveType: 'event',
  abilitySourceRestrictions: { targetField: 'self', name: 'Reader' },
  restrictions: { type: 'character' },
  targetZones: ['hand', 'frontLine', 'deck'],
});

function fixture() {
  const provider = createTestCard({
    gameCardId: 'provider',
    abilities: [
      {
        timing: 'continuous',
        id: 'grant',
        conditions: [{ type: 'zoneCheck', value: 'frontLine' }, { type: 'duringYourTurn' }],
        actions: [grant],
      },
    ],
  });
  const reader = createTestCard({ gameCardId: 'reader', name: 'Reader' });
  const card = createTestCard({ gameCardId: 'card', type: 'character', apCost: 1 });
  const event = createTestCard({ gameCardId: 'event', type: 'event', apCost: 1 });
  const G = createTestGameState({
    playerId: '0',
    turnPlayerId: '0',
    playerField: createTestField({
      frontLine: [reader, provider],
      hand: [card, event],
    }),
  });
  G.turnHistory.events.push({
    type: 'playedCard',
    cardId: 'reader',
    playerId: '0',
    cardType: 'character',
    zone: 'frontLine',
  });
  G.fieldEffects.push({
    type: 'playCostReduction',
    playerId: '0',
    duration: 'turn',
    sourceCardId: 'reader',
    useLimit: 1,
    reduction: { ap: 1 },
    restrictions: { type: 'event', zones: ['hand'] },
  });
  const choose = (use: EffectiveTypeUse, enabled: boolean, source = 'provider', player = '0') =>
    setEffectiveTypeChoiceHandler(
      G,
      { type: 'setEffectiveTypeChoice', choiceKey: 'substitute', use, enabled },
      source,
      player,
    );
  const history = (source = 'reader') =>
    playedThisTurnHandler(
      G,
      { type: 'historyCheck', value: 'playedThisTurn', restrictions: { type: 'event' } },
      source,
      '0',
    );
  const quote = (target = card) => quotePlayCost(G, target, '0', 'hand');
  return { G, provider, card, event, history, choose, quote };
}
it('keeps selection available and changes live history without spending the discount', () => {
  const { G, provider, card, event, history, choose, quote } = fixture();
  expect(history()).toBe(false);
  const context = { G, sourceCardId: 'reader', playerId: '0' };
  expect(matchesRestrictions(card, { type: 'event' }, context)).toBe(true);
  choose('playHistory', true, 'other');
  choose('playHistory', true, 'provider', '1');
  expect(history()).toBe(false);
  expect(choose('playHistory', true)).toBe(1);
  expect(choose('playHistory', true)).toBe(0);
  expect(history()).toBe(true);
  expect(history('provider')).toBe(false);
  expect(quote().cost.apCost).toBe(1);
  consumeQuotedPlayCostReductions(G, quote());
  expect(quote(event).cost.apCost).toBe(0);
  choose('playHistory', false);
  expect(history()).toBe(false);
  choose('playHistory', true);
  G.playerField.frontLine.pop();
  G.playerField.energyLine.push(provider);
  expect(history()).toBe(false);
});
it('allows spending or saving a one-use discount without changing history', () => {
  const { G, event, choose, history, quote } = fixture();
  choose('playCost', true);
  expect(quote().cost.apCost).toBe(0);
  expect(history()).toBe(false);
  choose('playCost', false);
  expect(quote().cost.apCost).toBe(1);
  expect(quote(event).cost.apCost).toBe(0);
  choose('playCost', true);
  consumeQuotedPlayCostReductions(G, quote());
  expect(quote(event).cost.apCost).toBe(1);
});
it('rejects choices on unscoped, intrinsic or materialized grants', () => {
  for (const override of [
    { abilitySourceRestrictions: undefined },
    { intrinsic: true },
    { duration: 'turn' },
  ]) {
    expect(AddEffectiveTypeActionSchema.safeParse({ ...grant, ...override }).success).toBe(false);
  }
});

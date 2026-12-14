import { describe, expect, test } from 'vitest';
import type { AbilityCost, CardRestrictions } from '@core-types';
import { createTestCard, createTestGameState } from '../../test/factories';
import {
  matchesHandToSidelineRestrictions,
  prepareHandToSidelineEnergyDecision,
  resolveHandToSidelineEnergyDecision,
} from './handToSidelineEnergy';

describe('hand-to-sideline required-energy profiles', () => {
  test('prompts per instance and applies the accepted alternate only to that copy', () => {
    const G = createTestGameState();
    const first = createTestCard({
      gameCardId: 'taka-a',
      requiredEnergy: 0,
      color: 'red',
      handToSidelineRequiredEnergy: { alternate: { requiredEnergy: 3, color: 'blue' } },
    });
    const second = createTestCard({
      gameCardId: 'taka-b',
      requiredEnergy: 0,
      color: 'red',
      handToSidelineRequiredEnergy: { alternate: { requiredEnergy: 3, color: 'blue' } },
    });
    G.playerField.hand = [first, second];
    G.activeResolution = { playerId: '0', actionIndex: 0 };

    const cost: AbilityCost = { discardRestrictions: { energyMin: 3, color: ['blue'] } };
    expect(prepareHandToSidelineEnergyDecision(G, cost, 'source', '0', 'taka-a')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
    });
    expect(resolveHandToSidelineEnergyDecision(G, '0', true)).toBe(true);
    expect(
      matchesHandToSidelineRestrictions(G, first, cost.discardRestrictions, 'source', '0'),
    ).toBe(true);
    expect(
      matchesHandToSidelineRestrictions(G, second, cost.discardRestrictions, 'source', '0'),
    ).toBe(true);
  });

  test('declining preserves printed zero and does not match Blue three', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'taka',
      requiredEnergy: 0,
      color: 'red',
      handToSidelineRequiredEnergy: { alternate: { requiredEnergy: 3, color: 'blue' } },
    });
    G.playerField.hand = [card];
    G.activeResolution = { playerId: '0', actionIndex: 0 };
    const cost: AbilityCost = { discardRestrictions: { energyMin: 3, color: ['blue'] } };
    expect(prepareHandToSidelineEnergyDecision(G, cost, 'source', '0', 'taka')).toBeDefined();
    expect(resolveHandToSidelineEnergyDecision(G, '0', false)).toBe(true);
    expect(
      matchesHandToSidelineRestrictions(G, card, cost.discardRestrictions, 'source', '0'),
    ).toBe(false);
    expect(card.requiredEnergy).toBe(0);
  });

  test('ordinary cards retain generic printed restriction matching', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'ordinary', requiredEnergy: 3, color: 'red' });
    G.playerField.hand = [card];
    expect(matchesHandToSidelineRestrictions(G, card, { color: ['red'] }, 'source', '0')).toBe(
      true,
    );
    expect(matchesHandToSidelineRestrictions(G, card, { color: ['blue'] }, 'source', '0')).toBe(
      false,
    );
  });

  test('alternate profile satisfies nested anyOf color and energy restrictions', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'taka-any-of',
      name: 'TAKA MEDAL',
      requiredEnergy: 0,
      color: 'red',
      handToSidelineRequiredEnergy: { alternate: { requiredEnergy: 3, color: 'blue' } },
    });
    G.playerField.hand = [card];
    G.activeResolution = { playerId: '0', actionIndex: 0 };
    const restrictions: CardRestrictions = {
      anyOf: [{ color: ['green'] }, { color: ['blue'], energyMin: 3 }],
    };
    expect(matchesHandToSidelineRestrictions(G, card, restrictions, 'source', '0')).toBe(true);
    G.activeResolution.handToSidelineEnergyProfiles = {
      [card.gameCardId]: { requiredEnergy: 3, color: 'blue' },
    };
    expect(
      matchesHandToSidelineRestrictions(
        G,
        card,
        {
          anyOf: [
            { color: ['blue'], name: 'Other Card' },
            { color: ['red'], name: 'TAKA MEDAL' },
          ],
        },
        'source',
        '0',
      ),
    ).toBe(false);
    expect(
      matchesHandToSidelineRestrictions(
        G,
        card,
        { anyOf: [{ name: 'Other Card' }, { anyOf: [{ color: ['blue'], energyMin: 3 }] }] },
        'source',
        '0',
      ),
    ).toBe(true);
  });
});

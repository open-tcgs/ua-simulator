import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { getCountContribution } from './countContribution';

describe('getCountContribution', () => {
  it('uses declaration restrictions and does not change physical or distinct counts', () => {
    const card = createTestCard({
      gameCardId: 'contributor',
      affinities: '[SampleGroup]',
      abilities: [
        {
          id: 'printed-contribution',
          timing: 'continuous',
          conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
          countContribution: { amount: 1, restrictions: { affinity: 'SampleGroup' } },
          actions: [],
        },
      ],
    });
    const G = createTestGameState({ playerField: createTestField({ energyLine: [card] }) });
    const restrictions = { affinity: 'SampleGroup' };

    expect(getCountContribution(G, '0', undefined, [card], restrictions)).toBe(1);
    expect(getCountContribution(G, '0', undefined, [], restrictions)).toBe(0);
    expect(getCountContribution(G, '0', undefined, [card], restrictions, { distinct: true })).toBe(
      0,
    );
    expect(G.playerField.energyLine).toEqual([card]);
  });

  it('suppresses printed contributions while retaining granted contributions', () => {
    const card = createTestCard({
      gameCardId: 'contributor',
      affinities: '[SampleGroup]',
      abilities: [
        {
          id: 'printed-contribution',
          timing: 'continuous',
          countContribution: { amount: 1, restrictions: { affinity: 'SampleGroup' } },
          actions: [],
        },
      ],
      tempAbilities: [],
      suppressionEffects: [{ duration: 'turn', scope: 'base' }],
    });
    card.tempAbilities = [{ ...card.abilities[0]!, id: 'granted-contribution' }];
    const G = createTestGameState({ playerField: createTestField({ frontLine: [card] }) });

    expect(getCountContribution(G, '0', undefined, [card], { affinity: 'SampleGroup' })).toBe(1);
    card.tempAbilities = [];
    expect(getCountContribution(G, '0', undefined, [card], { affinity: 'SampleGroup' })).toBe(0);
  });
});

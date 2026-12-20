import { GameState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { getEffectiveActionValue } from './getEffectiveActionValue';
import { createTestCard, createTestGameState } from '../../test/factories';

describe('getEffectiveActionValue', () => {
  type TestAction = Parameters<typeof getEffectiveActionValue>[1];

  it('should return the canonical amount if no conditionalValue exists', () => {
    const action: TestAction = { type: 'modifyBP', amount: 1 };
    expect(getEffectiveActionValue({} as GameState, action, '', '0')).toBe(1);
  });

  it('should return conditional value if condition matches', () => {
    const action: TestAction = {
      type: 'modifyBP',
      amount: 1,
      conditionalValue: [
        {
          conditions: [{ type: 'historyCheck', value: 'sidelinedThisTurn' }],
          value: 2,
        },
      ],
    };
    const G = { turnHistory: { sidelinedThisTurn: true } } as unknown as GameState;
    expect(getEffectiveActionValue(G, action, '', '0')).toBe(2);
  });

  it('should return base value if entries exist but none match', () => {
    const action: TestAction = {
      type: 'modifyBP',
      amount: 1,
      conditionalValue: [
        {
          conditions: [{ type: 'historyCheck', value: 'sidelinedThisTurn' }],
          value: 2,
        },
      ],
    };
    const G = {
      turnHistory: { sidelinedThisTurn: false },
      playerField: { sidelined: [] },
      playerTwoField: { sidelined: [] },
      playerId: '0',
    } as unknown as GameState;
    expect(getEffectiveActionValue(G, action, '', '0')).toBe(1);
  });

  it('should evaluate conditionalValue with trigger cause context', () => {
    const G = createTestGameState();
    const sungJinwoo = createTestCard({ gameCardId: 'sample-fighter', name: 'SampleEP' });
    G.playerField.frontLine = [sungJinwoo];

    const action: TestAction = {
      type: 'playCard',
      target: 'choice',
      playState: 'resting',
      conditionalValue: [
        {
          value: 'active',
          conditions: [
            {
              type: 'causeRestriction',
              causeRestriction: { name: 'SampleEP' },
            },
          ],
        },
      ],
    };

    expect(
      getEffectiveActionValue(G, action, 'source-card', '0', {
        playerId: '0',
        causeCardId: 'sample-fighter',
      }),
    ).toBe('active');
  });

  it('should return value from dynamicCount if it exists', () => {
    const action: TestAction = {
      type: 'modifyBP',
      dynamicCount: {
        source: 'handCount',
        baseValue: 1000,
        perCount: 500,
      },
    };
    const G = createTestGameState();
    G.playerField.hand = [createTestCard(), createTestCard()]; // Clear and add 2 cards

    // 1000 + 2 * 500 = 2000
    expect(getEffectiveActionValue(G, action, '', '0')).toBe(2000);
  });

  it('should resolve dynamicCount against the explicit source card id', () => {
    const sourceCard = createTestCard({
      gameCardId: 'source-card',
      cardsUnder: [
        createTestCard({ gameCardId: 'private-under', visibility: 'private' }),
        createTestCard({ gameCardId: 'public-under', visibility: 'public' }),
      ],
    });
    const G = createTestGameState();
    G.playerField.frontLine = [sourceCard];

    const action: TestAction = {
      type: 'modifyBP',
      dynamicCount: {
        source: 'cardsUnderCount',
        baseValue: 1000,
        perCount: 500,
        restrictions: { visibility: 'hidden' },
      },
    };

    expect(getEffectiveActionValue(G, action, 'source-card', '0')).toBe(1500);
  });

  it('should read canonical keyword field for gainKeyword actions', () => {
    const action: TestAction = { type: 'gainKeyword', keyword: 'impact' };
    expect(getEffectiveActionValue({} as GameState, action, '', '0')).toBe('impact');
  });

  it('should read canonical amount field for gainEnergyGeneration actions', () => {
    const action: TestAction = { type: 'gainEnergyGeneration', amount: 2 };
    expect(getEffectiveActionValue({} as GameState, action, '', '0')).toBe(2);
  });

  it('should read canonical amount field for reduceRequiredEnergy actions', () => {
    const action: TestAction = { type: 'reduceRequiredEnergy', amount: 3 };
    expect(getEffectiveActionValue({} as GameState, action, '', '0')).toBe(3);
  });

  it('should read canonical reduction field for reducePlayCost actions', () => {
    const reduction = { ap: 1, energy: 2 };
    const action: TestAction = { type: 'reducePlayCost', reduction };
    expect(getEffectiveActionValue({} as GameState, action, '', '0')).toEqual(reduction);
  });
});

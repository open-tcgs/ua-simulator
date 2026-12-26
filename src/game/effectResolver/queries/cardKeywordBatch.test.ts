import { describe, expect, it, vi } from 'vitest';
import { createTestCard, createTestCombatState, createTestGameState } from '../../test/factories';
import {
  getCantBeBlockedBpMax,
  getEffectiveMergedKeywordValue,
  getEffectiveMergedKeywordValues,
} from './cardKeywords';
import { getImpactValue } from './getImpactValue';
import { projectLegacyResolvedEffects } from '../../attributes/projectLegacyResolvedAttributes';
import * as passives from './evaluatePassiveEffects';
import * as decisionQueries from './decisionQueryContext';

const keys = ['impact', 'impact+', 'nullifyImpact'] as const;

function fixture() {
  const card = createTestCard({
    gameCardId: 'keyword-batch',
    keywords: { impact: { name: 'impact', value: 1 } },
    tempKeywords: { impact: { name: 'impact', value: 2 } },
    abilities: [
      {
        id: 'keyword-batch-own-turn',
        timing: 'duringYourTurn',
        actions: [
          { type: 'gainKeyword', target: 'self', keyword: 'impact', count: 3 },
          { type: 'gainKeyword', target: 'self', keyword: 'nullifyImpact', count: 1 },
        ],
      },
    ],
  });
  const G = createTestGameState({ playerId: '0', playerTwoId: '1' });
  G.playerField.frontLine = [card];
  return { card, G };
}

describe('batched effective keyword queries', () => {
  it.each([
    [2000, 3000],
    [3000, 2000],
  ])(
    'uses the higher threshold for overlapping block restrictions (%i and %i BP)',
    (first, second) => {
      const { card, G } = fixture();
      for (const value of [first, second]) {
        G.fieldEffects.push({
          type: 'resolvedKeywordGrant',
          sourceCardId: card.gameCardId,
          targetCardId: card.gameCardId,
          playerId: '0',
          duration: 'turn',
          keyword: 'cantBeBlockedBpMax',
          value,
        });
      }
      expect(getCantBeBlockedBpMax(card, G, '0')).toBe(3000);
      expect(
        projectLegacyResolvedEffects(G, '1', '0').playerField.frontLine[0]?.tempKeywords
          .cantBeBlockedBpMax?.value,
      ).toBe(3000);
    },
  );

  it('shares location and passive evaluation, preserving ordered and duplicate keywords', () => {
    const { card, G } = fixture();
    const evaluate = vi.spyOn(passives, 'evaluateCardPassives');
    const locate = vi.spyOn(decisionQueries, 'decisionCardContainer');
    try {
      expect(getEffectiveMergedKeywordValues(card, [...keys, 'impact'], G, '0')).toEqual([
        4, 0, 1, 4,
      ]);
      expect(evaluate).toHaveBeenCalledTimes(1);
      const batchedLocations = locate.mock.calls.length;
      expect(batchedLocations).toBeGreaterThan(0);
      expect(getEffectiveMergedKeywordValues(card, [], G, '0')).toEqual([]);
      expect(evaluate).toHaveBeenCalledTimes(1);
      expect(locate).toHaveBeenCalledTimes(batchedLocations);
      locate.mockClear();
      evaluate.mockClear();
      expect(
        [...keys, 'impact' as const].map((key) =>
          getEffectiveMergedKeywordValue(card, key, G, '0'),
        ),
      ).toEqual([4, 0, 1, 4]);
      expect(evaluate).toHaveBeenCalledTimes(4);
      expect(locate.mock.calls.length).toBeGreaterThan(batchedLocations);
      expect(locate.mock.calls.length).toBeLessThan(batchedLocations * 4);
    } finally {
      evaluate.mockRestore();
      locate.mockRestore();
    }
  });

  it('does not retain results across turns, temporary grants, suppression or zone changes', () => {
    const { card, G } = fixture();
    const compare = (turn: string) =>
      expect(getEffectiveMergedKeywordValues(card, keys, G, turn)).toEqual(
        keys.map((key) => getEffectiveMergedKeywordValue(card, key, G, turn)),
      );
    compare('0');
    compare('1');
    card.tempKeywords = { 'impact+': { name: 'impact+', value: 2 } };
    compare('0');
    card.suppressionEffects = [{ duration: 'turn', scope: 'base' }];
    compare('0');
    card.suppressionEffects = [];
    G.playerField.frontLine = [];
    G.playerField.hand = [card];
    compare('0');
    expect(getEffectiveMergedKeywordValues(card, keys, G, '0')).toEqual([1, 2, 0]);
    G.playerField.hand = [];
    G.playerTwoField.energyLine = [card];
    compare('0');
    compare('1');
  });

  it('keeps field-removal results separate for every requested keyword', () => {
    const { card, G } = fixture();
    const source = createTestCard({
      gameCardId: 'remover',
      abilities: [
        {
          id: 'remove',
          timing: 'continuous',
          actions: [],
        },
      ],
    });
    G.playerTwoField.frontLine = [source];
    G.combatState = createTestCombatState({
      attackerId: '1',
      attackerIndex: 0,
      attackerZone: 'frontLine',
      blockerCardId: card.gameCardId,
    });
    G.fieldEffects = [
      {
        type: 'keywordRemoval',
        keyword: 'impact',
        count: 2,
        target: 'battleOpponent',
        sourceCardId: 'remover',
        sourceAbilityId: 'remove',
        sourceTiming: 'continuous',
        playerId: '1',
        duration: 'whileSourceOnField',
      },
    ];
    const expected = keys.map((key) => getEffectiveMergedKeywordValue(card, key, G, '0'));
    expect(expected).toEqual([2, 0, 1]);
    expect(getEffectiveMergedKeywordValues(card, keys, G, '0')).toEqual(expected);
  });

  it('preserves printed and temporary semantics without a game state', () => {
    const { card } = fixture();
    expect(getEffectiveMergedKeywordValues(card, keys)).toEqual([3, 0, 0]);
    card.suppressionEffects = [{ duration: 'turn', scope: 'base' }];
    expect(getEffectiveMergedKeywordValues(card, keys)).toEqual([2, 0, 0]);
  });

  it('does not evaluate a different live keyword condition during a keyed read', () => {
    const { card, G } = fixture();
    const readConditions = vi.fn(() => []);
    card.abilities.push({
      id: 'unrelated-snipe',
      timing: 'continuous',
      actions: [{ type: 'gainKeyword', keyword: 'snipe' }],
      get conditions() {
        return readConditions();
      },
    });

    expect(getEffectiveMergedKeywordValue(card, 'impact', G, '0')).toBe(4);
    expect(readConditions).not.toHaveBeenCalled();
    expect(getEffectiveMergedKeywordValue(card, 'snipe', G, '0')).toBe(1);
    expect(readConditions).toHaveBeenCalled();
  });

  it('folds mixed grants by keyword and projects them once alongside a live aura', () => {
    const { card, G } = fixture();
    card.tempKeywords.impact = { name: 'impact', value: 2, grantedValue: 2 };
    card.tempKeywords['impact+'] = { name: 'impact+', value: 1, grantedValue: 1 };
    G.fieldEffects.push(
      {
        type: 'resolvedKeywordGrant',
        sourceCardId: 'private-grant-source',
        sourceAbilityId: 'private-grant-ability',
        targetCardId: card.gameCardId,
        playerId: '0',
        duration: 'turn',
        keyword: 'impact+',
        value: 2,
      },
      {
        type: 'resolvedKeywordGrant',
        sourceCardId: 'private-grant-source',
        targetCardId: card.gameCardId,
        playerId: '0',
        duration: 'turn',
        keyword: 'impact',
        value: 1,
      },
    );

    expect(getImpactValue(card, G, '0')).toBe(7);
    expect(getImpactValue(card, G, '1')).toBe(6);

    const projected = projectLegacyResolvedEffects(G, '1', '0');
    const projectedCard = projected.playerField.frontLine[0];
    expect(getImpactValue(projectedCard, projected, '0')).toBe(7);
    expect(projectedCard.tempKeywords.impact?.value).toBe(3);
    const opponentTurnView = projectLegacyResolvedEffects(G, '1', '1');
    expect(getImpactValue(opponentTurnView.playerField.frontLine[0], opponentTurnView, '1')).toBe(
      6,
    );
    expect(projected.fieldEffects).toEqual([]);
    expect(JSON.stringify(projected)).not.toMatch(/private-grant-source|private-grant-ability/);
    expect(card.tempKeywords['impact+']?.value).toBe(1);
    expect(G.fieldEffects).toHaveLength(2);
  });
});

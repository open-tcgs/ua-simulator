import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { removeKeywordHandler } from './removeKeyword';
import { gainKeywordHandler } from './gainKeyword';
import { getImpactValue } from '../effectResolver/queries/getImpactValue';

describe('removeKeywordHandler', () => {
  it('preserves no-duration temp keyword removal behavior', () => {
    const target = createTestCard({
      gameCardId: 'target-card',
      tempKeywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
      keywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
    });
    const G = createTestGameState();
    G.playerTwoField.frontLine = [target];

    const affected = removeKeywordHandler(
      G,
      { type: 'removeKeyword', target: 'opponentAll', keyword: 'nullifyImpact' },
      'source-card',
      '0',
    );

    expect(affected).toBe(1);
    expect(target.tempKeywords.nullifyImpact).toBeUndefined();
    expect(target.keywords.nullifyImpact).toEqual({ name: 'nullifyImpact', value: 1 });
    expect(G.fieldEffects).toHaveLength(0);
  });

  it('reduces mixed stored Impact bonuses without changing printed Impact or source identity', () => {
    const target = createTestCard({
      gameCardId: 'mixed-impact',
      tempKeywords: { 'impact+': { name: 'impact+', value: 1, grantedValue: 1 } },
      keywords: { impact: { name: 'impact', value: 1 } },
    });
    const G = createTestGameState();
    G.playerField.frontLine = [target];
    gainKeywordHandler(
      G,
      { type: 'gainKeyword', keyword: 'impact+', target: 'self', count: 3 },
      target.gameCardId,
      '0',
    );
    const remove = { type: 'removeKeyword', keyword: 'impact+', target: 'self' } as const;

    expect(getImpactValue(target, G, '0')).toBe(5);
    expect(removeKeywordHandler(G, { ...remove, count: 2 }, target.gameCardId, '0')).toBe(1);
    expect(getImpactValue(target, G, '0')).toBe(3);
    expect(G.fieldEffects).toMatchObject([
      { type: 'resolvedKeywordGrant', sourceCardId: target.gameCardId, value: 2 },
    ]);
    expect(removeKeywordHandler(G, remove, target.gameCardId, '0')).toBe(1);
    expect(getImpactValue(target, G, '0')).toBe(1);
    expect(target.keywords.impact?.value).toBe(1);
    expect(G.fieldEffects).toEqual([]);
  });

  it('creates a restriction-mode field effect for turn-scoped keyword removal', () => {
    const target = createTestCard({
      gameCardId: 'target-card',
      tempKeywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
      keywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
    });
    const G = createTestGameState({
      activeResolution: {
        ability: { id: 'event-ability', timing: 'activateMain', actions: [] },
        sourceCardId: 'event-source',
        playerId: '0',
      },
    });
    G.playerTwoField.frontLine = [target];

    const affected = removeKeywordHandler(
      G,
      {
        type: 'removeKeyword',
        target: 'opponentAll',
        keyword: 'nullifyImpact',
        duration: 'turn',
        restrictions: { type: 'character', zones: ['frontLine'], targetField: 'opponent' },
      },
      'event-source',
      '0',
    );

    expect(affected).toBe(1);
    expect(target.tempKeywords.nullifyImpact).toEqual({ name: 'nullifyImpact', value: 1 });
    expect(target.keywords.nullifyImpact).toEqual({ name: 'nullifyImpact', value: 1 });
    expect(G.fieldEffects).toContainEqual({
      type: 'keywordRemoval',
      targetMode: 'restriction',
      keyword: 'nullifyImpact',
      count: undefined,
      targetRestrictions: { type: 'character', zones: ['frontLine'], targetField: 'opponent' },
      conditions: [],
      sourceCardId: 'event-source',
      sourceAbilityId: 'event-ability',
      sourceTiming: 'activateMain',
      playerId: '0',
      duration: 'turn',
    });
  });

  it('snapshots identity targets for turn-scoped removal', () => {
    const source = createTestCard({
      gameCardId: 'source-card',
      tempKeywords: { snipe: { name: 'snipe', value: 1 } },
      keywords: { snipe: { name: 'snipe', value: 1 } },
    });
    const other = createTestCard({
      gameCardId: 'other-card',
      tempKeywords: { snipe: { name: 'snipe', value: 1 } },
      keywords: { snipe: { name: 'snipe', value: 1 } },
    });
    const enemy = createTestCard({
      gameCardId: 'enemy-card',
      tempKeywords: { snipe: { name: 'snipe', value: 1 } },
      keywords: { snipe: { name: 'snipe', value: 1 } },
    });
    const G = createTestGameState({
      activeResolution: {
        ability: { id: 'ability', timing: 'onAttackWin', actions: [] },
        sourceCardId: 'source-card',
        playerId: '0',
      },
    });
    G.playerField.frontLine = [source, other];
    G.playerTwoField.frontLine = [enemy];

    removeKeywordHandler(
      G,
      { type: 'removeKeyword', target: 'self', keyword: 'snipe', duration: 'turn' },
      'source-card',
      '0',
    );

    const effect = G.fieldEffects[0];
    expect(effect).toMatchObject({ targetMode: 'snapshot', targetCardIds: ['source-card'] });
    expect(effect).not.toHaveProperty('targetRestrictions');
  });

  it('fails loudly for unsupported duration-scoped action-handler lifetimes', () => {
    const G = createTestGameState();

    expect(() =>
      removeKeywordHandler(
        G,
        {
          type: 'removeKeyword',
          target: 'opponentAll',
          keyword: 'nullifyImpact',
          duration: 'attack',
        },
        'source-card',
        '0',
      ),
    ).toThrowError('Unsupported duration-scoped removeKeyword duration: attack');
  });
});

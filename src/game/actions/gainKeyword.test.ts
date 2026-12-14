import { describe, expect, it } from 'vitest';
import { gainKeywordHandler } from './gainKeyword';
import { getStoredKeywordEntry } from '../effectResolver/queries/resolvedKeywords';
import { createTestCard, createTestGameState } from '../test/factories';
import type { GainKeywordAction } from '@core-types';

describe('gainKeywordHandler follow-up protections', () => {
  it.each(['choose', 'gainKeyword', 'all'] as const)(
    'checks %s protection for an already chosen keyword recipient',
    (protectedAction) => {
      const source = createTestCard({ gameCardId: 'source' });
      const target = createTestCard({
        gameCardId: 'target',
        abilities: [
          {
            id: 'protection',
            timing: 'continuous',
            protection: [{ actions: [protectedAction], sourceOwner: 'opponent' }],
            actions: [],
          },
        ],
      });
      const G = createTestGameState({
        activeResolution: { playerId: '0', targets: ['target'] },
      });
      G.playerField.frontLine = [source];
      G.playerTwoField.frontLine = [target];

      gainKeywordHandler(
        G,
        { type: 'gainKeyword', target: 'lastChosen', keyword: 'immobile' },
        'source',
        '0',
      );

      expect(getStoredKeywordEntry(target, 'immobile', G)?.value).toBe(
        protectedAction === 'choose' ? 1 : undefined,
      );
    },
  );
});

describe('gainKeywordHandler resultCountMode', () => {
  it.each([
    [2, 0],
    [8, 2],
  ])('uses complete removal groups with %i cards', (removed, expected) => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target' });
    G.playerField.frontLine = [target];
    G.playerField.removal = Array.from({ length: removed }, () => createTestCard());

    const affected = gainKeywordHandler(
      G,
      {
        type: 'gainKeyword',
        target: 'self',
        keyword: 'damage+',
        dynamicKeywordCount: { source: 'removalCount', baseValue: 0, perCount: 1, groupSize: 3 },
      },
      'target',
      '0',
    );

    expect(affected).toBe(expected === 0 ? 0 : 1);
    expect(getStoredKeywordEntry(target, 'damage+', G)?.value ?? 0).toBe(expected);
  });

  it('returns target count by default', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target', type: 'character' });
    G.playerField.frontLine = [target];
    const action: GainKeywordAction = {
      type: 'gainKeyword',
      target: 'choice',
      chosenTargets: ['target'],
      keyword: 'doubleAttack',
    };
    const result = gainKeywordHandler(G, action, 'source', '0', 5);
    expect(result).toBe(1);
    expect(getStoredKeywordEntry(target, 'doubleAttack', G)?.value).toBe(1);
  });

  it('preserves incoming count when resultCountMode is preserve', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target', type: 'character' });
    G.playerField.frontLine = [target];
    const action: GainKeywordAction = {
      type: 'gainKeyword',
      target: 'choice',
      chosenTargets: ['target'],
      keyword: 'doubleAttack',
      resultCountMode: 'preserve',
    };
    const result = gainKeywordHandler(G, action, 'source', '0', 3);
    // Keyword is still applied, but count propagation is preserved
    expect(result).toBe(3);
    expect(getStoredKeywordEntry(target, 'doubleAttack', G)?.value).toBe(1);
  });

  it('preserves even when keyword is invalid/empty', () => {
    const G = createTestGameState();
    const action = {
      type: 'gainKeyword',
      target: 'choice',
      chosenTargets: ['target'],
      keyword: '' as unknown as GainKeywordAction['keyword'],
      resultCountMode: 'preserve',
    } as GainKeywordAction;
    const result = gainKeywordHandler(G, action, 'source', '0', 2);
    expect(result).toBe(2);
  });

  it('without preserve, invalid keyword returns 0 regardless of lastCount', () => {
    const G = createTestGameState();
    const action = {
      type: 'gainKeyword',
      target: 'choice',
      chosenTargets: ['target'],
      keyword: '' as unknown as GainKeywordAction['keyword'],
    } as GainKeywordAction;
    const result = gainKeywordHandler(G, action, 'source', '0', 2);
    expect(result).toBe(0);
  });

  it('sequential preserve for Scarlet 052: 0 stays 0, 3 stays 3', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target', type: 'character' });
    G.playerField.frontLine = [target];
    const action: GainKeywordAction = {
      type: 'gainKeyword',
      target: 'choice',
      chosenTargets: ['target'],
      keyword: 'doubleAttack',
      resultCountMode: 'preserve',
    };
    expect(gainKeywordHandler(G, action, 'source', '0', 0)).toBe(0);
    expect(gainKeywordHandler(G, action, 'source', '0', 3)).toBe(3);
  });

  it('records duration and sourcePlayerId when duration is untilStartOfNextTurn', () => {
    const G = createTestGameState();
    const target = createTestCard({ gameCardId: 'target', type: 'character' });
    G.playerField.frontLine = [target];
    const action: GainKeywordAction = {
      type: 'gainKeyword',
      target: 'self',
      keyword: 'doubleBlock',
      duration: 'untilStartOfNextTurn',
    };
    expect(gainKeywordHandler(G, action, 'target', '0')).toBe(1);
    expect(getStoredKeywordEntry(target, 'doubleBlock', G)).toEqual({
      name: 'doubleBlock',
      value: 1,
      grantedValue: 1,
      duration: 'untilStartOfNextTurn',
      sourcePlayerId: '0',
    });
    expect(target.tempKeywords.doubleBlock).toBeUndefined();
    expect(G.fieldEffects).toEqual([
      expect.objectContaining({
        type: 'resolvedKeywordGrant',
        targetCardId: 'target',
        sourceCardId: 'target',
        keyword: 'doubleBlock',
        duration: 'untilStartOfNextTurn',
        playerId: '0',
      }),
    ]);
  });
});

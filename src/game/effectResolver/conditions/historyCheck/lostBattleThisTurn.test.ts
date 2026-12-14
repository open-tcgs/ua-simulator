import { describe, expect, it } from 'vitest';
import { createTestGameState } from '../../../test/factories';
import { historyCheckHandler } from '../historyCheck';
import type { ConditionBranch } from '../types';

const otherOwnLoss: ConditionBranch<'historyCheck'> = {
  type: 'historyCheck',
  value: 'lostBattleThisTurn',
  restrictions: { excludeSource: true },
};

describe('lostBattleThisTurn', () => {
  it('binds losses to the two recorded sides even with no live combatants', () => {
    const G = createTestGameState({ playerId: 'first', playerTwoId: 'second' });
    G.turnHistory.events.push({
      type: 'battleResolved',
      result: 'win',
      playerId: 'second',
      attackerId: 'winner',
      blockerId: 'loser',
    });

    expect(historyCheckHandler(G, otherOwnLoss, 'source', 'first')).toBe(true);
    expect(historyCheckHandler(G, otherOwnLoss, 'source', 'second')).toBe(false);
    expect(historyCheckHandler(G, otherOwnLoss, 'loser', 'first')).toBe(false);
    expect(
      historyCheckHandler(G, { ...otherOwnLoss, restrictions: undefined }, 'loser', 'first'),
    ).toBe(true);
  });

  it('rejects missing opponents, invalid owners, non-battles and uncommitted results', () => {
    const G = createTestGameState();
    G.turnHistory.events.push(
      { type: 'battleResolved', result: 'loss', playerId: '0', attackerId: 'incomplete' },
      {
        type: 'battleResolved',
        result: 'win',
        playerId: 'unknown-seat',
        attackerId: 'unknown-winner',
        blockerId: 'unknown-loser',
      },
      { type: 'battleResolved', result: 'notBlocked', playerId: '0', attackerId: 'direct' },
    );
    expect(
      historyCheckHandler(G, otherOwnLoss, 'source', '0', {
        playerId: '0',
        attackerCardId: 'not-committed',
        blockerCardId: 'blocker',
        battleResult: 'loss',
      }),
    ).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { createTestGameState, createTestTurnHistory } from '../../test/factories';
import { attackCountHandler } from './attackCount';

describe('attackCount condition', () => {
  it('distinguishes source-instance and player-relative counts', () => {
    const G = createTestGameState({
      turnHistory: createTestTurnHistory({
        attackCount: { source: 2, ally: 3, opposingAttacker: 1 },
        attackCountByPlayer: { '0': 5, '1': 1 },
      }),
    });
    const equals = { type: 'attackCount', operator: '==' } as const;

    expect(attackCountHandler(G, { ...equals, value: 2 }, 'source', '0')).toBe(true);
    expect(attackCountHandler(G, { ...equals, value: 5, targetField: 'self' }, 'source', '0')).toBe(
      true,
    );
    expect(
      attackCountHandler(G, { ...equals, value: 1, targetField: 'opponent' }, 'source', '0'),
    ).toBe(true);
    expect(
      attackCountHandler(
        G,
        { ...equals, value: 5, targetField: 'opponent' },
        'opposingAttacker',
        '1',
      ),
    ).toBe(true);
    expect(attackCountHandler(G, { ...equals, value: 6, targetField: 'any' }, 'source', '0')).toBe(
      true,
    );
  });

  it('treats an absent count as zero without borrowing another scope’s count', () => {
    const G = createTestGameState({
      turnHistory: createTestTurnHistory({
        attackCount: { source: 2 },
        attackCountByPlayer: undefined,
      }),
    });
    const equalsZero = { type: 'attackCount', operator: '==', value: 0 } as const;

    expect(attackCountHandler(G, equalsZero, 'never-attacked', '0')).toBe(true);
    expect(attackCountHandler(G, { ...equalsZero, targetField: 'self' }, 'source', '0')).toBe(true);
  });

  it('recovers side counts from declarations in a turn without indexed totals', () => {
    const G = createTestGameState({
      turnHistory: createTestTurnHistory({
        attackCountByPlayer: undefined,
        events: [
          {
            type: 'attackDeclared',
            attackerId: 'earlier-opponent-attacker',
            playerId: '1',
            cardSnapshot: { cardNumber: 'test', name: 'Attacker', type: 'character' },
          },
        ],
      }),
    });
    const condition = { type: 'attackCount', operator: '==', value: 1 } as const;

    expect(attackCountHandler(G, { ...condition, targetField: 'self' }, 'source', '1')).toBe(true);
    expect(attackCountHandler(G, { ...condition, targetField: 'opponent' }, 'source', '0')).toBe(
      true,
    );
    expect(attackCountHandler(G, { ...condition, targetField: 'self' }, 'source', '0')).toBe(false);
  });
});

import { describe, it, expect } from 'vitest';
import { fieldComparisonHandler } from './fieldComparison';
import type { GameState } from '../../../types/gameState/state';
import type { CardCondition } from '../../../types/rules/conditions/schema';
import { createTestCard, createTestGameState, GameTestDriver } from '../../test';
import { CardConditionSchema } from '../../../types/rules/conditions/schema';

const fewerActive = {
  type: 'fieldComparison',
  value: 'frontLine',
  operator: '<',
  restrictions: { type: 'character', isResting: false },
} as const;

describe('filtered field comparison', () => {
  it('rejects filters on raw counters and unsupported restrictions', () => {
    expect(CardConditionSchema.parse(fewerActive)).toEqual(fewerActive);
    expect(
      CardConditionSchema.safeParse({ ...fewerActive, value: 'energyAvailable' }).success,
    ).toBe(false);
    expect(
      CardConditionSchema.safeParse({
        ...fewerActive,
        restrictions: { ...fewerActive.restrictions, targetField: 'opponent' },
      }).success,
    ).toBe(false);
  });
  it('counts matching characters on both sides relative to the source controller', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [
      createTestCard({ restForDuration: 0 }),
      createTestCard({ restForDuration: 0 }),
      createTestCard({ restForDuration: 1 }),
    ];
    G.playerTwoField.frontLine = [
      createTestCard({ restForDuration: 0 }),
      createTestCard({ type: 'site', restForDuration: 0 }),
      createTestCard({ restForDuration: 1 }),
    ];
    expect(fieldComparisonHandler(G, fewerActive, '', '1')).toBe(true);
    expect(fieldComparisonHandler(G, fewerActive, '', '0')).toBe(false);
    expect(
      fieldComparisonHandler(
        G,
        { ...fewerActive, restrictions: { type: 'character', isResting: true } },
        '',
        '1',
      ),
    ).toBe(false);
    expect(
      fieldComparisonHandler(
        G,
        { type: 'fieldComparison', value: 'frontLine', operator: '==' },
        '',
        '1',
      ),
    ).toBe(true);
  });
  it.each([1, 2])(
    'uses the post-declaration active counts against %i active defenders',
    async (n) => {
      const d = new GameTestDriver(undefined, { stage: 'combat', turn: 3 });
      d.setTurn('0').setLife('0', 5).setLife('1', 5);
      const attacker = d.addCard(
        createTestCard({
          restForDuration: 0,
          abilities: [
            {
              id: 'ready',
              timing: 'onAttack',
              conditions: [fewerActive],
              actions: [{ type: 'switchState', target: 'self', state: 'active' }],
            },
          ],
        }),
        { zone: 'frontLine' },
      );
      d.addCard(createTestCard({ restForDuration: 0 }), { zone: 'frontLine' });
      for (let i = 0; i < 2; i++)
        d.addCard(createTestCard({ restForDuration: i < n ? 0 : 1 }), {
          zone: 'frontLine',
          player: '1',
        });
      await d.attack(attacker);
      expect(d.findCard(attacker)?.restForDuration).toBe(n === 2 ? 0 : 1);
    },
  );
});
describe('fieldComparisonHandler', () => {
  const createGameState = (
    p1Energy: number,
    p2Energy: number,
    p1HandSize: number,
    p2HandSize: number,
  ) =>
    ({
      playerField: {
        energyAvailable: p1Energy,
        hand: Array(p1HandSize).fill({}),
      },
      playerTwoField: {
        energyAvailable: p2Energy,
        hand: Array(p2HandSize).fill({}),
      },
      playerId: '0',
    }) as unknown as GameState;

  it('should compare energyAvailable with ==', () => {
    const G = createGameState(4, 4, 0, 0);
    const condition: CardCondition = {
      type: 'fieldComparison',
      operator: '==',
      value: 'energyAvailable',
    };
    expect(fieldComparisonHandler(G, condition, '', '0')).toBe(true);
  });

  it('should compare energyAvailable with >', () => {
    const G = createGameState(5, 4, 0, 0);
    const condition: CardCondition = {
      type: 'fieldComparison',
      operator: '>',
      value: 'energyAvailable',
    };
    expect(fieldComparisonHandler(G, condition, '', '0')).toBe(true);
  });

  it('should compare energyAvailable with <=', () => {
    const G = createGameState(4, 5, 0, 0);
    const condition: CardCondition = {
      type: 'fieldComparison',
      operator: '<=',
      value: 'energyAvailable',
    };
    expect(fieldComparisonHandler(createGameState(5, 5, 0, 0), condition, '', '0')).toBe(true);
    expect(fieldComparisonHandler(G, condition, '', '0')).toBe(true);
  });

  it('should compare hand lengths', () => {
    const G = createGameState(0, 0, 3, 2);
    const condition: CardCondition = { type: 'fieldComparison', operator: '>', value: 'hand' };
    expect(fieldComparisonHandler(G, condition, '', '0')).toBe(true);
  });

  it('should return false if energies are not equal with ==', () => {
    const G = createGameState(4, 5, 0, 0);
    const condition: CardCondition = {
      type: 'fieldComparison',
      operator: '==',
      value: 'energyAvailable',
    };
    expect(fieldComparisonHandler(G, condition, '', '0')).toBe(false);
  });

  it('should handle player 2 context correctly', () => {
    const G = {
      playerField: { energyAvailable: 4 },
      playerTwoField: { energyAvailable: 5 },
      playerId: '0',
    } as unknown as GameState;
    // When checked from Player 2 (id '1') view
    const condition: CardCondition = {
      type: 'fieldComparison',
      operator: '>',
      value: 'energyAvailable',
    };
    expect(fieldComparisonHandler(G, condition, '', '1')).toBe(true); // 5 > 4
  });
});

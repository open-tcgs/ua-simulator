import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState, GameTestDriver } from './test';
import { CardConditionSchema } from '../types/rules/conditions/schema';
import { aggregateCountHandler } from './effectResolver/conditions/aggregateCount';

const fieldSum = {
  source: 'zoneAggregate',
  zone: 'field',
  targetField: 'self',
  mode: 'sum',
  property: 'requiredEnergy',
  restrictions: { type: 'character' },
} as const;
function total(value: number) {
  return { type: 'aggregateCount' as const, operator: '>=' as const, value, sources: [fieldSum] };
}
describe('current field required energy', () => {
  it('accepts only a single character energy sum, independently from count sources', () => {
    expect(CardConditionSchema.parse(total(25))).toEqual(total(25));
    for (const invalid of [
      { property: 'power' },
      { mode: 'count' },
      { zone: 'hand' },
      { restrictions: { type: 'site' } },
      { distinctBy: 'name' },
    ])
      expect(
        CardConditionSchema.safeParse({ ...total(25), sources: [{ ...fieldSum, ...invalid }] })
          .success,
      ).toBe(false);
    expect(
      CardConditionSchema.safeParse({ ...total(25), sources: [fieldSum, fieldSum] }).success,
    ).toBe(false);
  });
  it('counts each character once across lines and reads live energy, ignoring deck-only values', () => {
    const G = createTestGameState();
    const front = createTestCard({
      gameCardId: 'front',
      requiredEnergy: 10,
      intrinsicColorIdentity: { colors: 'all', requiredEnergyColors: 'all' },
      cardsUnder: [createTestCard({ requiredEnergy: 20 })],
    });
    const energy = createTestCard({
      gameCardId: 'energy',
      requiredEnergy: 5,
      alternateRequiredEnergy: [{ zones: ['deck'], requiredEnergy: 22, color: 'green' }],
    });
    G.playerField.frontLine = [
      front,
      createTestCard({ gameCardId: 'site', type: 'site', requiredEnergy: 25 }),
    ];
    G.playerField.energyLine = [energy];
    G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'enemy', requiredEnergy: 25 })];
    const matches = (n: number) => aggregateCountHandler(G, total(n), 'source', '0');
    expect(matches(15)).toBe(true);
    expect(matches(16)).toBe(false);
    G.fieldEffects.push({
      type: 'modifyRequiredEnergy',
      sourceCardId: 'source',
      playerId: '0',
      targetRestrictions: { cardId: 'front' },
      value: 1,
      duration: 'turn',
    });
    expect(matches(15)).toBe(false);
    expect(matches(14)).toBe(true);
    G.fieldEffects = [];
    expect(matches(15)).toBe(true);
  });
  it('loses the fifteen-energy BP bonus as soon as a character leaves', async () => {
    const d = new GameTestDriver(undefined, { stage: 'main', turn: 3 });
    d.setTurn('0').setLife('0', 5).setLife('1', 5);
    const owner = d.addCard(
      createTestCard({
        power: 3000,
        requiredEnergy: 5,
        abilities: [
          {
            id: 'threshold',
            timing: 'duringYourTurn',
            conditions: [total(15)],
            actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
          },
        ],
      }),
      { zone: 'frontLine' },
    );
    const ally = d.addCard(
      createTestCard({
        requiredEnergy: 10,
        abilities: [
          {
            id: 'leave',
            timing: 'activateMain',
            actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'hand' }],
          },
        ],
      }),
      { zone: 'energyLine' },
    );
    expect(d.getPower(owner)).toBe(4000);
    await d.activateMainAbility(ally, 'leave');
    expect(d.isInZone(ally, 'hand', '0')).toBe(true);
    expect(d.getPower(owner)).toBe(3000);
  });
  it.each([19, 20])('checks the current %i energy on attack', async (value) => {
    const d = new GameTestDriver(undefined, { stage: 'combat', turn: 3 });
    d.setTurn('0').setLife('0', 5).setLife('1', 5);
    const attacker = d.addCard(
      createTestCard({
        requiredEnergy: 5,
        restForDuration: 0,
        abilities: [
          {
            id: 'draw',
            timing: 'onAttack',
            conditions: [total(20)],
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      }),
      { zone: 'frontLine' },
    );
    d.addCard(createTestCard({ requiredEnergy: value - 5 }), { zone: 'energyLine' });
    d.addCard(createTestCard(), { zone: 'deck' });
    const before = d.field('0').hand.length;
    await d.attack(attacker);
    expect(d.field('0').hand.length).toBe(before + (value === 20 ? 1 : 0));
  });
});

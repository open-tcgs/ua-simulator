import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../test';
import { CardAbilitySchema } from '../../types/actions/schemas';

const watch = {
  id: 'observe',
  timing: 'onSidelined',
  conditions: [
    { type: 'isNotSource' },
    { type: 'duringOpponentsTurn' },
    { type: 'zoneCheck', value: 'frontLine' },
    { type: 'zoneCheck', checkProperty: 'previousZone', value: 'life' },
    { type: 'triggeringCardMatch', restrictions: { targetField: 'self', hasTriggerType: 'draw' } },
  ],
  actions: [{ type: 'modifyBP', target: 'self', amount: 2000, duration: 'turn' }],
};

function setup(ability = CardAbilitySchema.parse(watch)) {
  const d = new GameTestDriver();
  d.setTurn('0').setLife('0', 4).setLife('1', 0);
  const watcher = d.addCard(createTestCard({ power: 2000, abilities: [ability] }), {
    id: 'watcher',
    zone: 'frontLine',
    player: '1',
  });
  const attack = d.addCard(
    createTestCard({
      restForDuration: 0,
      abilities: [
        { id: 'damage', timing: 'activateMain', actions: [{ type: 'dealDamage', count: 1 }] },
      ],
    }),
    { id: 'attack', zone: 'frontLine' },
  );
  const life = d.addCard(
    createTestCard({
      abilities: [
        {
          id: 'draw-trigger',
          timing: 'onTrigger',
          triggerType: 'draw',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    }),
    { id: 'life', zone: 'life', player: '1' },
  );
  d.addCard(createTestCard(), { id: 'spare', zone: 'life', player: '1' });
  return { d, life, watcher, attack };
}

describe('Life sideline after a Draw Trigger', () => {
  it('does not treat a Draw Trigger event played from hand as a Life departure', async () => {
    const { d, watcher } = setup(
      CardAbilitySchema.parse({
        ...watch,
        conditions: watch.conditions.filter(({ type }) => type !== 'duringOpponentsTurn'),
      }),
    );
    const event = d.addCard(
      createTestCard({
        type: 'event',
        requiredEnergy: 0,
        apCost: 1,
        abilities: [
          {
            id: 'event-trigger',
            timing: 'onTrigger',
            triggerType: 'draw',
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      }),
      { id: 'event', zone: 'hand', player: '1' },
    );
    d.setTurn('1').updateAvailableAp('1', 3);
    await d.playCard(event, 'frontLine');
    expect(d.isInZone(event, 'sidelined', '1')).toBe(true);
    expect(d.getPower(watcher)).toBe(2000);
  });

  it('confirms before drawing and commits a sideline watcher only on acceptance', async () => {
    const ability = CardAbilitySchema.parse({
      ...watch,
      oncePerTurn: true,
      optional: true,
      confirmOptionalBeforeActions: true,
      actions: [
        { type: 'draw', count: 1 },
        {
          type: 'sideline',
          target: 'choice',
          count: 1,
          restrictions: { zones: ['hand'], minSelection: 1, maxSelection: 1 },
        },
      ],
    });
    expect(CardAbilitySchema.safeParse({ ...ability, optional: false }).success).toBe(false);
    expect(CardAbilitySchema.safeParse({ ...ability, cost: { ap: 1 } }).success).toBe(false);
    const declined = setup(ability);
    const hand = declined.d.field('1').hand.length;
    await declined.d.resolveDirectAttack(declined.attack, declined.life);
    await declined.d.confirmOptional(false, '1');
    expect(declined.d.G.pendingAbilities[0]?.ability.id).toBe(ability.id);
    await declined.d.confirmOptional(false, '1');
    expect(declined.d.field('1').hand).toHaveLength(hand);
    expect(declined.d.G.turnHistory.usedAbilities).not.toContain(ability.id);
    expect(declined.d.G.pendingAbilities).toHaveLength(0);

    const { d, attack, life } = setup(ability);
    const before = d.field('1').hand.length;
    await d.resolveDirectAttack(attack, life);
    await d.confirmOptional(false, '1');
    expect(d.field('1').hand).toHaveLength(before);
    expect(d.G.turnHistory.usedAbilities).not.toContain(ability.id);
    await d.confirmOptional(true, '1');
    expect(d.G.turnHistory.usedAbilities).toContain(ability.id);
    expect(d.field('1').hand).toHaveLength(before + 1);
    await expect(d.skipAbility('1')).rejects.toThrow(/illegal/);
    await d.pickTargets([d.field('1').hand[0].gameCardId], '1');
    expect(d.field('1').hand).toHaveLength(before);
  });

  it.each(['direct', 'decline', 'ability'])(
    'observes once when the staged card actually settles (%s)',
    async (method) => {
      const { d, life, watcher, attack } = setup();
      if (method === 'ability') {
        await d.activateMainAbility(attack, 'damage');
        await d.pickTargets([life], '0');
      } else await d.resolveDirectAttack(attack, life);
      expect(d.getPower(watcher)).toBe(2000);
      await d.confirmOptional(method !== 'decline', '1');
      expect(d.isInZone(life, 'sidelined', '1')).toBe(true);
      expect(d.getPower(watcher)).toBe(4000);
    },
  );
});

import { describe, expect, it } from 'vitest';
import { GameTestDriver, createTestCard } from './test';
import { CardAbilitySchema } from '../types/actions/schemas';

const menu = {
  id: 'conditional-menu',
  timing: 'activateMain',
  resolveActionsBeforeChoice: true,
  selfChoosesIf: {
    conditions: [
      {
        type: 'cardExists',
        restrictions: { targetField: 'self', zones: ['frontLine'], name: 'Support' },
      },
    ],
  },
  actions: [{ type: 'sideline', target: 'self' }],
  choices: [1, 2].map((count) => ({
    id: String(count),
    description: 'Draw ' + count,
    choicePlayer: 'opponent',
    actions: [{ type: 'draw', count }],
  })),
};

describe('conditional menu controller', () => {
  it('requires a nonempty condition and an opponent-owned menu', () => {
    for (const patch of [
      { choices: undefined },
      { choices: menu.choices.slice(1) },
      { choices: [menu.choices[0], { ...menu.choices[1], choicePlayer: 'self' }] },
      { selfChoosesIf: { conditions: [] } },
    ]) {
      expect(CardAbilitySchema.safeParse({ ...menu, ...patch }).success).toBe(false);
    }
  });

  it.each([true, false])(
    'checks support after pre-choice actions (remaining %s)',
    async (extra) => {
      const d = new GameTestDriver()
        .setTurn('0')
        .setLife('0', 4)
        .setLife('1', 4)
        .updateAvailableAp('0', 3);
      const ability = CardAbilitySchema.parse(menu);
      d.addCard(createTestCard({ name: 'Support', abilities: [ability] }), {
        id: 'source',
        zone: 'frontLine',
      });
      if (extra) d.addCard(createTestCard({ name: 'Support' }), { zone: 'frontLine' });
      d.addCard(createTestCard(), { id: 'drawn', zone: 'deck' });
      d.addCard(createTestCard(), { id: 'second-draw', zone: 'deck' });
      await d.activateMainAbility('source');
      expect(d.isInZone('source', 'sidelined', '0')).toBe(true);
      const owner = extra ? '0' : '1';
      await d.waitForActivePlayerStage(owner, 'pickAbilityChoice');
      await d.pickChoice('2', owner);
      expect(d.isInZone('drawn', 'hand', '0')).toBe(true);
      expect(d.isInZone('second-draw', 'hand', '0')).toBe(true);
    },
  );
});

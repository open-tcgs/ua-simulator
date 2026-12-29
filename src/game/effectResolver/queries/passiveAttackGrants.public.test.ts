import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../../test';
import { CardAbilitySchema } from '../../../types/actions/schemas';

function setup(player: '0' | '1' = '0', timing = 'duringYourTurn') {
  const d = new GameTestDriver();
  d.setLife('0', 5).setLife('1', 5);
  const grant = CardAbilitySchema.parse({
    id: 'passive-grant',
    timing,
    actions: [
      {
        type: 'gainAbility',
        target: 'all',
        restrictions: { targetField: 'self', zones: ['frontLine', 'energyLine'], name: 'Runner' },
        grantedAbility: {
          id: 'runner-on-attack',
          timing: 'onAttack',
          actions: [{ type: 'modifyBP', target: 'self', amount: 500, duration: 'turn' }],
        },
      },
    ],
  });
  d.addCard(createTestCard({ name: 'Coach', type: 'site', power: 0, abilities: [grant] }), {
    id: 'coach',
    player,
    zone: 'energyLine',
  });
  for (const id of ['first', 'second', 'other']) {
    d.addCard(
      createTestCard({
        name: id === 'other' ? 'Other' : 'Runner',
        power: 3000,
        restForDuration: 0,
      }),
      { id, zone: 'frontLine' },
    );
  }
  return d;
}

describe('passively granted attack abilities', () => {
  it.each([
    ['0', 'duringYourTurn', 'first', 3500],
    ['0', 'duringYourTurn', 'other', 3000],
    ['1', 'continuous', 'first', 3000],
    ['0', 'duringOpponentsTurn', 'first', 3000],
  ] as const)('checks provider %s timing %s for %s', async (player, timing, id, power) => {
    const d = setup(player, timing);
    expect((await d.attack(id)).applied).toBe(true);
    expect(d.getPower(id)).toBe(power);
    expect(d.getPower('second')).toBe(3000);
    expect(d.getPower('coach')).toBe(0);
  });
});

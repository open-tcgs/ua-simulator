import { expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { canStartAttack, moves } from './combat';

function mandatory(gameCardId: string) {
  return createTestCard({
    gameCardId,
    restForDuration: 0,
    keywords: { mustAttackIfAble: { name: 'mustAttackIfAble', value: 1 } },
  });
}

it('allows either mandatory attacker and rechecks priority before each declaration', () => {
  const G = createTestGameState({ stage: 'combat' });
  const ordinary = createTestCard({
    gameCardId: 'ordinary',
    restForDuration: 0,
    keywords: { snipe: { name: 'snipe', value: 1 } },
  });
  const first = mandatory('first');
  const second = mandatory('second');
  G.playerField.frontLine = [ordinary, first, second];
  G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'target' })];
  const eligible = () => G.playerField.frontLine.map(card => canStartAttack(G, card, '0', 'frontLine'));
  expect(eligible()).toEqual([false, true, true]);
  expect(moves.startAttack(G, 0, '0')).toEqual({ invalid: true });
  expect(moves.startSnipeAttack(G, 0, '0')).toEqual({ invalid: true });
  second.restForDuration = 1;
  expect(eligible()).toEqual([false, true, false]);
  first.restForDuration = 1;
  expect(eligible()).toEqual([true, false, false]);
});

it('only gives an energy-line mandatory attacker priority with permission to attack', () => {
  const G = createTestGameState({ stage: 'combat' });
  const ordinary = createTestCard({ gameCardId: 'ordinary', restForDuration: 0 });
  const energy = mandatory('energy');
  G.playerField.frontLine = [ordinary];
  G.playerField.energyLine = [energy];
  expect(canStartAttack(G, ordinary, '0', 'frontLine')).toBe(true);
  energy.keywords.attackFromEnergyLine = { name: 'attackFromEnergyLine', value: 1 };
  expect(canStartAttack(G, ordinary, '0', 'frontLine')).toBe(false);
  expect(canStartAttack(G, energy, '0', 'energyLine')).toBe(true);
});

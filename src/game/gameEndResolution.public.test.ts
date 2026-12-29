import { describe, expect, it } from 'vitest';
import type { EffectAction } from '../types/actions/publicTypes';
import {
  createTestCard,
  createTestField,
  createTestGameState,
  createTestTriggerBuffer,
  GameTestDriver,
} from './test';
import { getGameEndState } from './gameEnd';

const takeLife: EffectAction = {
  type: 'moveToZone',
  target: 'choice',
  destinationZone: 'hand',
  count: 1,
  restrictions: { zones: ['life'], targetField: 'self', minSelection: 1, maxSelection: 1 },
};
const buff: EffectAction = {
  type: 'modifyBP',
  target: 'choice',
  amount: 2000,
  duration: 'turn',
  restrictions: {
    type: 'character',
    targetField: 'self',
    zones: ['frontLine'],
    minSelection: 0,
    maxSelection: 1,
  },
};
const refill: EffectAction = {
  type: 'draw',
  count: 1,
  destinationZone: 'life',
  conditions: [{ type: 'lifeCount', operator: '==', value: 0 }],
};
const loss = { winner: '1', reason: 'lifeDepleted' };

function setup(actions: EffectAction[], stock = true) {
  const d = new GameTestDriver(undefined, {
    playerField: createTestField({ deck: [] }),
    playerTwoField: createTestField(),
  });
  d.setTurn('0').setLife('0', 1).setLife('1', 3);
  if (stock) d.addCard(createTestCard(), { id: 'refill', zone: 'deck', player: '0' });
  d.addCard(
    createTestCard({ power: 2000, abilities: [{ id: 'take', timing: 'activateMain', actions }] }),
    { id: 'source', zone: 'frontLine', player: '0' },
  );
  return d;
}
async function take(d: GameTestDriver) {
  const id = d.field('0').life[0].gameCardId;
  expect((await d.activateMainAbility('source', 'take')).applied).toBe(true);
  if (d.resolution?.validTargets?.includes(id))
    expect((await d.pickTargets([id])).applied).toBe(true);
  expect(d.isInZone(id, 'hand', '0')).toBe(true);
  expect(d.field('0').life).toHaveLength(0);
}
describe('Life depletion during ordinary resolution', () => {
  it('defers only inside the matching active resolution that moved Life', () => {
    const pending = createTestTriggerBuffer({ playerId: '0', sourceCardId: 'source' });
    pending.ability = { ...pending.ability, actions: [takeLife, buff, refill] };
    const G = createTestGameState({
      playerField: createTestField({ life: [] }),
      playerTwoField: createTestField({ life: [createTestCard()] }),
      pendingAbilities: [pending],
    });
    const active = {
      phase: 'ITERATING_ACTIONS' as const,
      ability: pending.ability,
      actionIndex: 1,
      playerId: '0',
      sourceCardId: 'source',
      lastMovedCardSourceZone: 'life',
      lastMovedCardId: 'last',
    };
    for (const override of [
      { playerId: '1' },
      { actionIndex: 3 },
      { sourceCardId: 'other' },
      { phase: undefined },
      { lastMovedCardSourceZone: 'deck' },
    ]) {
      G.activeResolution = { ...active, ...override };
      expect(getGameEndState(G, ['0', '1'])).toEqual(loss);
    }
    G.activeResolution = active;
    expect(getGameEndState(G, ['0', '1'])).toBe(false);
    G.pendingGameEnd = { winner: '1', reason: 'deckDepleted' };
    expect(getGameEndState(G, ['0', '1'])).toBe(G.pendingGameEnd);
    G.pendingGameEnd = undefined;
    G.pendingAbilities = [];
    expect(getGameEndState(G, ['0', '1'])).toEqual(loss);
  });
  it.each([true, false])(
    'survives the zero-Life prompt and refills after a character pick (selected=%s)',
    async (selected) => {
      const d = setup([takeLife, buff, refill]);
      await take(d);
      expect(d.getStoreState('0').ctx.gameover).toBeUndefined();
      expect(d.resolution?.validTargets).toEqual(['source']);
      expect((await d.pickTargets(selected ? ['source'] : [])).applied).toBe(true);
      expect(d.isInZone('refill', 'life', '0')).toBe(true);
      expect(d.getPower('source')).toBe(selected ? 4000 : 2000);
      expect(d.getStoreState('0').ctx.gameover).toBeUndefined();
    },
  );
  it('loses after the intervening action when the deck is empty', async () => {
    const d = setup([takeLife, buff, refill], false);
    await take(d);
    expect(d.getStoreState('0').ctx.gameover).toBeUndefined();
    expect((await d.pickTargets(['source'])).applied).toBe(true);
    expect(d.getPower('source')).toBe(4000);
    expect(d.getStoreState('0').ctx.gameover).toEqual({ winner: '1' });
  });
  it('loses when the player declines an optional hand-to-Life refill', async () => {
    const d = setup([
      takeLife,
      {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'life',
        restrictions: { zones: ['hand'], minSelection: 0, maxSelection: 1 },
      },
    ]);
    await take(d);
    expect(d.getStoreState('0').ctx.gameover).toBeUndefined();
    expect((await d.pickTargets([])).applied).toBe(true);
    expect(d.getStoreState('0').ctx.gameover).toEqual({ winner: '1' });
  });
  it.each(['none', 'opponent draw', 'opponent move'] as const)(
    'loses before an unrelated prompt with %s as the remaining refill',
    async (mode) => {
      const actions: EffectAction[] = [takeLife, buff];
      if (mode === 'opponent draw')
        actions.push({ type: 'draw', count: 1, destinationZone: 'life', targetPlayer: 'opponent' });
      if (mode === 'opponent move')
        actions.push({
          type: 'moveToZone',
          target: 'choice',
          destinationZone: 'life',
          restrictions: { zones: ['hand'], targetField: 'opponent' },
        });
      const d = setup(actions);
      await take(d);
      expect(d.getStoreState('0').ctx.gameover).toEqual({ winner: '1' });
    },
  );
  it('still loses immediately after a completed non-refilling action', async () => {
    const d = setup([takeLife]);
    await take(d);
    expect(d.getStoreState('0').ctx.gameover).toEqual({ winner: '1' });
  });
});

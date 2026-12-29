import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from './test';
import type { EffectAction, CardAbility } from '../types/actions/publicTypes';
import { EffectActionSchema } from '../types/actions/schemas';

const upgrade: EffectAction = {
  type: 'replacementEffect',
  effectType: 'battleLossHandToDeckBottom',
  restrictions: {
    targetField: 'self',
    type: 'character',
    name: { type: 'regex', value: 'Basara' },
  },
};
const bottom: EffectAction = { type: 'replacementEffect', effectType: 'battleLossToDeckBottom' };
const hand: EffectAction = { type: 'replacementEffect', effectType: 'battleLossToHand' };
function passive(action: EffectAction): CardAbility {
  return { id: 'override', timing: 'continuous', actions: [action] };
}
function setup(
  action: EffectAction | undefined,
  name = 'VF (Basara Nekki)',
  defenderReplacement = false,
) {
  const d = new GameTestDriver(undefined, {
    playerField: createTestField(),
    playerTwoField: createTestField({ deck: [] }),
  });
  d.setTurn('0').setLife('0', 4).setLife('1', 4);
  d.addCard(
    createTestCard({
      name,
      power: 4000,
      restForDuration: 0,
      abilities: action ? [passive(action)] : [],
    }),
    { id: 'winner', player: '0', zone: 'frontLine' },
  );
  d.addCard(
    createTestCard({
      power: 2000,
      restForDuration: 0,
      abilities: defenderReplacement
        ? [passive({ type: 'replacementEffect', effectType: 'battleLossToEnergyLineSelf' })]
        : [],
    }),
    { id: 'loser', player: '1', zone: 'frontLine' },
  );
  d.addCard(createTestCard(), { id: 'top', player: '1', zone: 'deck' });
  return d;
}
function provider(
  d: GameTestDriver,
  player: '0' | '1' = '0',
  suppressed = false,
  zone = 'frontLine',
) {
  d.addCard(
    createTestCard({
      abilitiesSuppressed: suppressed,
      abilities: [{ ...passive(upgrade), conditions: [{ type: 'zoneCheck', value: 'frontLine' }] }],
    }),
    { id: 'provider', player, zone },
  );
}
async function battle(d: GameTestDriver) {
  expect((await d.attack('winner', '0')).applied).toBe(true);
  expect((await d.targetLife(0)).applied).toBe(true);
  expect((await d.declareBlock('loser', '1')).applied).toBe(true);
}
describe('winning battle bottom-deck replacement', () => {
  it('requires an explicit friendly character selector on the text change', () => {
    for (const action of [bottom, upgrade])
      expect(EffectActionSchema.safeParse(action).success).toBe(true);
    for (const restrictions of [
      undefined,
      {},
      { targetField: 'opponent', type: 'character', name: 'X' },
      { type: 'character', targetField: 'self', name: 'X', bpMin: 1 },
    ]) {
      expect(EffectActionSchema.safeParse({ ...upgrade, restrictions }).success).toBe(false);
    }
    expect(EffectActionSchema.safeParse({ ...bottom, destinationZone: 'hand' }).success).toBe(
      false,
    );
  });
  it('moves only the defeated character to the bottom in one battle movement', async () => {
    const d = setup(bottom);
    await battle(d);
    expect(d.field('1').deck.map((c) => c.gameCardId)).toEqual(['loser', 'top']);
    expect(
      d.G.turnHistory.events.filter((e) => e.type === 'movedToZone' && e.cardId === 'loser'),
    ).toMatchObject([{ from: 'frontLine', to: 'deck' }]);
    expect(d.G.turnHistory.events.some((e) => e.type === 'sidelined')).toBe(false);
  });
  it('rewrites a matching ally hand replacement and preserves its source', async () => {
    const d = setup(hand);
    provider(d);
    await battle(d);
    expect(d.field('1').deck[0].gameCardId).toBe('loser');
    expect(d.findCard('winner')?.abilities[0].actions[0]).toEqual(hand);
  });
  it.each(['suppressed', 'enemy', 'energyLine', 'wrong name'])(
    'leaves the original hand replacement intact for %s',
    async (mode) => {
      const d = setup(hand, mode === 'wrong name' ? 'Klan Klang' : undefined);
      provider(
        d,
        mode === 'enemy' ? '1' : '0',
        mode === 'suppressed',
        mode === 'energyLine' ? 'energyLine' : 'frontLine',
      );
      await battle(d);
      expect(d.isInZone('loser', 'hand', '1')).toBe(true);
    },
  );
  it.each([undefined, 'battleLossToRemoval'] as const)(
    'does not grant or rewrite a different replacement (%s)',
    async (effectType) => {
      const d = setup(effectType ? { type: 'replacementEffect', effectType } : undefined);
      provider(d);
      await battle(d);
      expect(d.isInZone('loser', effectType ? 'removal' : 'sidelined', '1')).toBe(true);
    },
  );
  it('retains priority for an eligible loser-owned energy-line replacement', async () => {
    const d = setup(bottom, undefined, true);
    await battle(d);
    expect(d.isInZone('loser', 'energyLine', '1')).toBe(true);
  });
});

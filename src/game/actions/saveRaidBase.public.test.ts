import { embeddedTestCard } from '../test/builders';
import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../test';
import { CardAbilitySchema } from '../../types/actions/schemas';
import { applyRaid } from '../movement/stackTopology';

const actions = [
  {
    type: 'sideline',
    target: 'choice',
    count: 1,
    saveResultAs: 'top',
    saveRaidBaseAs: 'base',
    restrictions: {
      name: 'Koyomi Araragi',
      type: 'character',
      targetField: 'self',
      zones: ['frontLine', 'energyLine'],
      minSelection: 0,
      maxSelection: 1,
    },
  },
  {
    type: 'playCard',
    target: 'savedResult',
    resultKey: 'top',
    zones: ['sidelined'],
    playState: 'active',
    conditions: [{ type: 'savedResultCount', resultKey: 'top', operator: '==', value: 1 }],
  },
  {
    type: 'moveToZone',
    target: 'choice',
    destinationZone: 'hand',
    conditions: [{ type: 'savedResultCount', resultKey: 'base', operator: '>=', value: 1 }],
    restrictions: {
      zones: ['sidelined'],
      savedResultKey: 'base',
      targetField: 'self',
      minSelection: 0,
      maxSelection: 1,
    },
  },
];
const name = 'Koyomi Araragi';
function setup(move = false, replacement = false) {
  const d = new GameTestDriver().setLife('0', 4).setLife('1', 4);
  const ability = CardAbilitySchema.parse({
    id: 'recover-base',
    timing: 'activateMain',
    actions: move
      ? [{ ...actions[0], type: 'moveToZone', destinationZone: 'sidelined' }, ...actions.slice(1)]
      : actions,
  });
  d.addCard(createTestCard({ abilities: [ability] }), { id: 'source', zone: 'frontLine' });
  const card = (gameCardId: string) => createTestCard({ gameCardId, name });
  const stack = applyRaid(card('top'), applyRaid(card('step'), card('base')));
  if (replacement)
    embeddedTestCard(stack).abilities = [
      CardAbilitySchema.parse({
        id: 'replace',
        timing: 'continuous',
        actions: [],
        departureReplacement: { destinationZone: 'removal', optional: true },
      }),
    ];
  d.addCard(embeddedTestCard(stack), { id: 'top', zone: 'frontLine' });
  d.addCard(embeddedTestCard(applyRaid(card('other'), card('wrong'))), {
    id: 'other',
    zone: 'energyLine',
  });
  d.addCard(card('copy'), { id: 'copy', zone: 'sidelined' });
  d.addCard(card('plain'), { id: 'plain', zone: 'energyLine' });
  return d;
}

describe('saveRaidBaseAs', () => {
  it.each([false, true])(
    'binds the actual Raid base before replaying a stepped top (moveToZone=%s)',
    async (move) => {
      const d = setup(move);
      await d.activateMainAbility('source', 'recover-base');
      await d.pickTargets(['top']);
      expect(d.resolution?.savedActionResults).toMatchObject({ top: ['top'], base: ['base'] });
      await d.pickPlacement('energyLine');
      expect(d.isInZone('top', 'energyLine', '0')).toBe(true);
      expect(d.findCard('top')?.isRaided).toBeFalsy();
      expect(d.resolution?.validTargets).toEqual(['base']);
      for (const id of ['copy', 'wrong', 'step'])
        await expect(d.pickTarget(id)).rejects.toThrow(/illegal/);
      await d.pickTargets(['base']);
      expect(d.isInZone('base', 'hand', '0')).toBe(true);
      expect(d.isInZone('step', 'sidelined', '0')).toBe(true);
      expect(d.findCard('other')?.raidedCard).toBe('wrong');
    },
  );

  it.each([false, true])(
    'publishes only after declining a replacement (moveToZone=%s)',
    async (move) => {
      const d = setup(move, true);
      await d.activateMainAbility('source', 'recover-base');
      await d.pickTargets(['top']);
      expect(d.stage).toBe('pickMoveReplacement');
      expect(d.resolution?.savedActionResults?.base).toEqual([]);
      await d.declineMoveReplacement('0');
      await d.pickPlacement('frontLine');
      expect(d.resolution?.validTargets).toEqual(['base']);
      await d.pickTargets([]);
      expect(d.isInZone('base', 'sidelined', '0')).toBe(true);
    },
  );
  it.each([false, true])(
    'does not recover a base after a redirect (moveToZone=%s)',
    async (move) => {
      const d = setup(move, true);
      await d.activateMainAbility('source', 'recover-base');
      await d.pickTargets(['top']);
      await d.acceptMoveReplacement('top', '0');
      expect(d.isInZone('top', 'removal', '0')).toBe(true);
      expect(d.isInZone('base', 'hand', '0')).toBe(false);
      expect(d.resolution).toBeFalsy();
      expect(d.G.pendingPlayCard).toBeFalsy();
    },
  );
  it('replays an ordinary character without offering unrelated cards', async () => {
    const d = setup();
    await d.activateMainAbility('source', 'recover-base');
    await d.pickTargets(['plain']);
    await d.pickPlacement('frontLine');
    expect(d.isInZone('plain', 'frontLine', '0')).toBe(true);
    expect(d.resolution).toBeFalsy();
    expect(d.isInZone('copy', 'sidelined', '0')).toBe(true);
  });

  it('rejects a shared result key, empty key or unrelated destination', () => {
    for (const action of [
      { ...actions[0], saveRaidBaseAs: 'top' },
      { ...actions[0], saveRaidBaseAs: ' ' },
      { type: 'moveToZone', target: 'choice', destinationZone: 'hand', saveRaidBaseAs: 'base' },
    ]) {
      expect(
        CardAbilitySchema.safeParse({ id: 'bad', timing: 'onPlayed', actions: [action] }).success,
      ).toBe(false);
    }
  });
});

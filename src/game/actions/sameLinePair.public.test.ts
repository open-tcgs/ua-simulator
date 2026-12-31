import { embeddedTestCard } from '../test/builders';
import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from '../test';
import { getValidTargetsForAction } from '../effectResolver/queries/getValidTargetsForAction';
import { canExecuteActionStep } from '../effectResolver/logic/confirmAbilityTargets/executeActionStep';
import { lineMoveHandler } from './lineMove';
import { LineMoveActionSchema } from '../../types/actions/lineMove';
import type { EffectAction } from '../../types/actions/publicTypes';

const actions: EffectAction[] = [
  {
    type: 'chooseTarget',
    target: 'choice',
    resultKey: 'pair',
    restrictions: {
      name: 'Yotsugi Ononoki',
      targetField: 'self',
      zones: ['frontLine', 'energyLine'],
      type: 'character',
      minSelection: 1,
      maxSelection: 1,
    },
  },
  {
    type: 'chooseTarget',
    target: 'choice',
    resultKey: 'pair',
    saveMode: 'append',
    restrictions: {
      type: 'character',
      targetField: 'self',
      zones: ['frontLine', 'energyLine'],
      sameLineAsSavedResult: 'pair',
      excludeSavedResultKey: 'pair',
      minSelection: 0,
      maxSelection: 1,
    },
  },
  {
    type: 'lineMove',
    mode: 'moveOrSwap',
    target: 'choice',
    simultaneous: true,
    restrictions: {
      type: 'character',
      targetField: 'self',
      zones: ['frontLine', 'energyLine'],
      savedResultKey: 'pair',
      minSelection: 1,
      maxSelection: 2,
    },
  },
  { type: 'restandAp', count: 1 },
];
const move = (sourceId: string) => ({ sourceId, kind: 'move' as const });
const swap = (sourceId: string, partnerId: string) => ({
  sourceId,
  kind: 'swap' as const,
  partnerId,
});

async function start(spaces = 2) {
  const d = new GameTestDriver(undefined, {
    playerField: createTestField(),
    playerTwoField: createTestField(),
  });
  d.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 1);
  const add = (id: string, zone: 'frontLine' | 'energyLine', name = id, player: '0' | '1' = '0') =>
    d.addCard(createTestCard({ name, cardNumber: 'TEST-' + id }), { id, zone, player });
  add('anchor', 'frontLine', 'Yotsugi Ononoki');
  add('partner', 'frontLine');
  add('enemy', 'frontLine', 'enemy', '1');
  for (let i = 0; i < 4 - spaces; i++) add('other-' + i, 'energyLine');
  const event = d.addCard(
    createTestCard({
      cardNumber: 'TEST-PAIR',
      type: 'event',
      abilities: [{ id: 'pair', timing: 'onPlayed', actions }],
    }),
    { id: 'event', zone: 'hand', player: '0' },
  );
  await d.playCard(event, 'frontLine');
  expect(d.resolution?.validTargets).toEqual(['anchor']);
  await d.pickTargets(['anchor']);
  return d;
}

describe('simultaneous line movement from a saved same-line pair', () => {
  it('publishes each move only after both sources have arrived', async () => {
    const d = await start();
    await d.pickTargets(['partner']);
    const G = structuredClone(d.G);
    G.playerField.frontLine.push(
      createTestCard({
        gameCardId: 'observer',
        abilities: [
          {
            id: 'watch-arrivals',
            timing: 'onLineMoved',
            conditions: [
              {
                type: 'lineMovementEvent',
                targetField: 'self',
                from: 'frontLine',
                to: 'energyLine',
              },
              {
                type: 'zoneCount',
                zones: ['energyLine'],
                fields: ['self'],
                operator: '>=',
                value: 4,
              },
            ],
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      }),
    );
    const group = {
      ...LineMoveActionSchema.parse(actions[2]),
      chosenTargets: ['anchor', 'partner'],
      lineMoveOutcomes: [move('anchor'), move('partner')],
    };
    expect(lineMoveHandler(G, group, 'event', '0', 0)).toBe(2);
    expect(G.triggerBuffer.map((t) => t.context?.triggeringCardId).sort()).toEqual([
      'anchor',
      'partner',
    ]);
  });

  it('requires a real saved field anchor to match a partner', async () => {
    const d = await start();
    expect(d.resolution?.validTargets).toEqual(['partner']);
    const G = structuredClone(d.G);
    for (const ids of [[], ['missing'], ['anchor', 'partner'], ['enemy']]) {
      G.activeResolution!.savedActionResults = { pair: ids };
      expect(getValidTargetsForAction(G, actions[1]!, '0', 'event')).toEqual([]);
    }
  });
  it('does not accept a replacement-enabled or unbound batch', () => {
    expect(LineMoveActionSchema.safeParse(actions[2]).success).toBe(true);
    expect(LineMoveActionSchema.safeParse({ ...actions[2], restrictions: {} }).success).toBe(false);
    expect(
      LineMoveActionSchema.safeParse({ ...actions[2], allowFieldReplacement: true }).success,
    ).toBe(false);
  });
  it('rejects an opposite-line partner, binds both sources, and emits one event per card', async () => {
    const d = await start();
    await expect(d.pickTarget('other-0')).rejects.toThrow();
    await d.pickTargets(['partner']);
    expect(d.resolution?.targets).toEqual(['anchor', 'partner']);
    await expect(
      d.confirmLineMoveSelection({ selectedSourceIds: ['anchor'], outcomes: [move('anchor')] }),
    ).rejects.toThrow();
    await expect(
      d.confirmLineMoveSelection({
        selectedSourceIds: ['anchor', 'partner'],
        outcomes: [move('anchor'), swap('partner', 'anchor')],
      }),
    ).rejects.toThrow();
    expect(d.field('0').frontLine).toHaveLength(2);
    expect(d.field('0').apAvailable).toBe(0);
    await d.confirmLineMoveSelection({
      selectedSourceIds: ['anchor', 'partner'],
      outcomes: [move('anchor'), move('partner')],
    });
    expect(d.field('0').frontLine).toHaveLength(0);
    expect(d.field('0').energyLine).toHaveLength(4);
    const moved = d.G.turnHistory.events.filter(
      (e) => e.type === 'movedToZone' && e.from === 'frontLine',
    );
    expect(moved).toHaveLength(2);
    expect(moved.map((e) => e.type === 'movedToZone' && e.cardId).sort()).toEqual([
      'anchor',
      'partner',
    ]);
    expect(moved[0]).toMatchObject({ zoneChangeCause: { movementBatchId: expect.any(String) } });
    expect(
      new Set(moved.map((e) => e.type === 'movedToZone' && e.zoneChangeCause?.movementBatchId))
        .size,
    ).toBe(1);
    expect(d.field('0').apAvailable).toBe(1);
  });
  it('leaves the anchor selected when its optional partner is declined', async () => {
    const d = await start();
    await d.confirmAbilityTargets();
    expect(d.resolution?.targets).toEqual(['anchor']);
    await d.confirmLineMoveSelection({ selectedSourceIds: ['anchor'], outcomes: [move('anchor')] });
    expect(d.isInZone('partner', 'frontLine', '0')).toBe(true);
    expect(d.isInZone('anchor', 'energyLine', '0')).toBe(true);
  });
  it('rejects a saved group when two characters would share the same swap partner', async () => {
    const d = await start(0);
    const pending = structuredClone(d.G);
    pending.activeResolution!.targets = ['partner'];
    expect(canExecuteActionStep(pending, pending.pendingAbilities[0])).toBe(true);
    for (const site of pending.playerField.energyLine.slice(1))
      embeddedTestCard(site).type = 'site';
    expect(canExecuteActionStep(pending, pending.pendingAbilities[0])).toBe(false);
    await d.pickTargets(['partner']);
    const G = structuredClone(d.G);
    for (const site of G.playerField.energyLine.slice(1))
      embeddedTestCard(site).type = 'site';
    expect(getValidTargetsForAction(G, actions[2]!, '0', 'event')).toEqual([]);
  });
  it('allows a swap alongside a move when the destination has one space', async () => {
    const d = await start(1);
    await d.pickTargets(['partner']);
    await d.confirmLineMoveSelection({
      selectedSourceIds: ['anchor', 'partner'],
      outcomes: [move('anchor'), swap('partner', 'other-0')],
    });
    expect(d.field('0').energyLine).toHaveLength(4);
    expect(d.isInZone('other-0', 'frontLine', '0')).toBe(true);
    expect(d.field('0').apAvailable).toBe(1);
  });
  it('rejects partial direct execution and uses independent swaps on a full line', async () => {
    const d = await start(0);
    await d.pickTargets(['partner']);
    const G = structuredClone(d.G);
    const before = structuredClone(G);
    const partial = {
      ...LineMoveActionSchema.parse(actions[2]),
      chosenTargets: ['anchor'],
      lineMoveOutcomes: [swap('anchor', 'other-0')],
    };
    expect(lineMoveHandler(G, partial, 'event', '0', 0)).toMatchObject({ status: 'INVALID' });
    expect(G).toEqual(before);
    const selectedSourceIds = ['anchor', 'partner'];
    for (const outcomes of [
      [move('anchor'), move('partner')],
      [swap('anchor', 'other-0'), swap('partner', 'other-0')],
    ]) {
      await expect(d.confirmLineMoveSelection({ selectedSourceIds, outcomes })).rejects.toThrow();
      expect(d.field('0').frontLine.map((c) => c.gameCardId)).toEqual(selectedSourceIds);
    }
    await d.confirmLineMoveSelection({
      selectedSourceIds,
      outcomes: [swap('anchor', 'other-0'), swap('partner', 'other-1')],
    });
    expect(
      d
        .field('0')
        .frontLine.map((c) => c.gameCardId)
        .sort(),
    ).toEqual(['other-0', 'other-1']);
    expect(d.field('0').energyLine).toHaveLength(4);
  });
});

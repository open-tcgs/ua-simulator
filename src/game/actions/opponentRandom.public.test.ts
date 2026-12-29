import { describe, expect, it } from 'vitest';
import { CardAbilitySchema } from '../../types/actions/schemas';
import type { GameState } from '../../types/gameState/state';
import { createTestCard, GameTestDriver, createTestField } from '../test';
import { createIntegrationMatch } from '../test/driver/integrationMatch';
const actions = [
  {
    type: 'lookAtTopDeck',
    lookId: 'blind',
    visibility: 'look',
    count: 7,
    chooser: 'opponentRandom',
    saveResultAs: 'pick',
  },
  {
    type: 'moveToZone',
    target: 'savedResult',
    resultKey: 'pick',
    destinationZone: 'hand',
    conditions: [
      {
        type: 'savedResultCardMatch',
        resultKey: 'pick',
        restrictions: { notAffinity: 'The Perfect Large Numbers Corps' },
      },
    ],
  },
  {
    type: 'playCard',
    target: 'savedResult',
    resultKey: 'pick',
    isInteractive: false,
    playState: 'resting',
    conditions: [
      {
        type: 'savedResultCardMatch',
        resultKey: 'pick',
        restrictions: { affinity: 'The Perfect Large Numbers Corps' },
      },
    ],
  },
  {
    type: 'placeRemainingLookedCards',
    lookId: 'blind',
    destination: 'bottom',
    orderMode: 'chooseOrder',
  },
];
const ability = CardAbilitySchema.parse({ id: 'blind-pick', timing: 'activateMain', actions });
describe('opponent random look', () => {
  it('replays the same seeded pick on a mixed seven-card window without serializing the remainder', async () => {
    const d = new GameTestDriver(undefined, { playerField: createTestField({ deck: [] }) });
    d.setLife('0', 5).setLife('1', 5);
    d.addCard(createTestCard({ abilities: [ability] }), { id: 'source', zone: 'frontLine' });
    for (let i = 0; i < 7; i++)
      d.addCard(
        createTestCard({
          name: 'secret-name-' + i,
          cardNumber: 'secret-number-' + i,
          visibility: 'hidden',
          affinities: i === 1 ? 'The Perfect Large Numbers Corps' : 'Other',
        }),
        { zone: 'deck', id: 'item-' + i },
      );
    const replay = async (seed: string) => {
      const match = await createIntegrationMatch(structuredClone(d.getSeed()), '0', seed);
      try {
        // The local test-only setGameState move contains the raw fixture.
        const setupEntries = match.getMoveLog('1').length;
        expect(JSON.stringify(match.getState('1'))).not.toMatch(
          /item-|secret-name-|secret-number-/,
        );
        expect((await match.activateMainAbility('source', '0', 'blind-pick')).applied).toBe(true);
        const window = match.getState('0').activeResolution?.deckWindows?.blind;
        expect(window?.exposedCardIds).toHaveLength(7);
        expect(window?.remainingCardIds).toHaveLength(6);
        const opposing = match.getState('1');
        expect(opposing.activeResolution?.savedActionResults).toBeUndefined();
        const expectPrivate = (value: unknown) => {
          const serialized = JSON.stringify(value);
          for (const id of window!.remainingCardIds) {
            const index = id.slice('item-'.length);
            for (const secret of [id, 'secret-name-' + index, 'secret-number-' + index])
              expect(serialized).not.toContain(secret);
          }
        };
        expectPrivate(opposing);
        const picked = window!.selectedCardIds[0];
        if (picked === 'item-1')
          expect((await match.choosePlacement('frontLine')).applied).toBe(true);
        expect(
          (await match.orderCards({ position: 'bottom', order: [...window!.remainingCardIds] }))
            .applied,
        ).toBe(true);
        const orderLog = (viewer: '0' | '1') =>
          match.getMoveLog(viewer).filter((entry) => entry.action.payload.type === 'orderCards');
        expect(orderLog('0')).toHaveLength(1);
        expect(orderLog('1')).toHaveLength(1);
        for (const id of window!.remainingCardIds) {
          expect(JSON.stringify(orderLog('0'))).toContain(id);
        }
        expectPrivate(match.getState('1'));
        expectPrivate(match.getMoveLog('1').slice(setupEntries));
        return picked;
      } finally {
        match.dispose();
      }
    };
    expect(await replay('known-seed')).toBe(await replay('known-seed'));
  });
  it.each([true, false])('chooses privately, match %s', async (hit) => {
    const d = new GameTestDriver(undefined, { playerField: createTestField({ deck: [] }) });
    d.setLife('0', 5).setLife('1', 5);
    d.addCard(createTestCard({ abilities: [ability] }), { id: 'source', zone: 'frontLine' });
    const ids = ['secret-1', 'secret-2', 'secret-3'];
    for (const id of ids)
      d.addCard(
        createTestCard({
          cardNumber: 'card-' + id,
          visibility: 'hidden',
          affinities: hit ? 'The Perfect Large Numbers Corps' : 'Other',
        }),
        { zone: 'deck', id },
      );
    expect((await d.activateMainAbility('source', 'blind-pick')).applied).toBe(true);
    const w = d.resolution!.deckWindows!.blind;
    expect(w.selectedCount).toBe(1);
    const picked = w!.selectedCardIds[0];
    const rest = ids.filter((x) => x !== picked);
    expect(d.resolution!.savedActionResults!.pick).toEqual([picked]);
    expect(w.remainingCardIds).toHaveLength(2);
    expect(w.remainingCardIds).toEqual(expect.arrayContaining(rest));
    if (hit) expect((await d.pickPlacement('frontLine')).applied).toBe(true);
    expect(d.isInZone(picked, hit ? 'frontLine' : 'hand', '0')).toBe(true);
    expect(d.stage).toBe('orderDeckCards');
    const view: GameState = d.getStoreState('1').G;
    expect(view.turnHistory.events.filter((e) => e.type === 'reveal')).toMatchObject([
      { cardId: picked, deckWindow: { randomChooserId: '1' } },
    ]);
    for (const id of rest) expect(JSON.stringify(view)).not.toContain(id);
    await expect(d.orderDeck(rest, [], 'bottom', { player: '1' })).rejects.toThrow();
    await expect(d.orderDeck([rest[0], rest[0]])).rejects.toThrow();
    await expect(d.orderDeck(rest, [picked])).rejects.toThrow();
    expect(d.resolution!.deckWindows!.blind.selectedCardIds).toEqual([picked]);
    expect((await d.orderDeck(rest)).applied).toBe(true);
    for (const id of rest) expect(JSON.stringify(d.getStoreState('1'))).not.toContain(id);
    expect(
      d
        .field('0')
        .deck.map((c) => c.gameCardId)
        .sort(),
    ).toEqual([...rest].sort());
  });
});

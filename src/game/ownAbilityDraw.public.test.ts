import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from './test';
import type { CardAbility, EffectAction } from '../types/actions/publicTypes';

type Player = '0' | '1';

function setup(player: Player = '0') {
  const field = (owner: Player) =>
    createTestField({
      hand: [],
      deck: Array.from({ length: 8 }, (_, index) =>
        createTestCard({ gameCardId: 'deck-' + owner + '-' + index }),
      ),
    });
  return new GameTestDriver(undefined, { playerField: field('0'), playerTwoField: field('1') })
    .setTurn(player)
    .setLife('0', 3)
    .setLife('1', 3);
}

const authoredWatcher: CardAbility = {
  id: 'ready-on-own-ability-draw',
  timing: 'onOwnAbilityDraw',
  conditions: [
    { type: 'duringYourTurn' },
    { type: 'triggerPhase', value: 'main' },
    { type: 'zoneCheck', value: 'frontLine' },
  ],
  actions: [
    { type: 'switchState', target: 'self', state: 'active' },
    { type: 'modifyBP', target: 'self', amount: 1000, duration: 'turn' },
  ],
};

function addWatcher(
  driver: GameTestDriver,
  player: Player,
  zone: 'frontLine' | 'energyLine' | 'hand' = 'frontLine',
  hadToBePlayedEarlier = false,
) {
  const ability = hadToBePlayedEarlier
    ? {
        ...authoredWatcher,
        conditions: [
          ...(authoredWatcher.conditions ?? []),
          { type: 'onlyTurnPlayed', value: false } as const,
        ],
      }
    : authoredWatcher;
  return driver.addCard(createTestCard({ power: 3000, restForDuration: 1, abilities: [ability] }), {
    zone,
    player,
  });
}

function addDrawer(
  driver: GameTestDriver,
  player: Player,
  actions: EffectAction[],
  timing: 'activateMain' | 'onAttack' = 'activateMain',
) {
  return driver.addCard(
    createTestCard({
      restForDuration: 0,
      abilities: [{ id: 'draw', timing, actions }],
    }),
    { zone: timing === 'onAttack' ? 'frontLine' : 'energyLine', player },
  );
}

function committedDraws(driver: GameTestDriver) {
  return driver.G.turnHistory.events.filter((event) => event.type === 'cardsDrawn');
}

describe('own ability draw triggers through public moves', () => {
  it.each(['0', '1'] as const)(
    'queues one trigger per draw action for player %s',
    async (player) => {
      const driver = setup(player);
      const opponent = player === '0' ? '1' : '0';
      const watcher = addWatcher(driver, player);
      const decoy = addWatcher(driver, player, 'energyLine');
      const opposing = addWatcher(driver, opponent);
      const drawer = addDrawer(driver, player, [
        { type: 'draw', count: 2 },
        { type: 'draw', count: 1 },
      ]);

      await driver.activateMainAbility(drawer, 'draw', player);

      expect(committedDraws(driver).filter((event) => event.reason === 'ability')).toMatchObject([
        { playerId: player, count: 2 },
        { playerId: player, count: 1 },
      ]);
      expect(driver.findCard(watcher)?.restForDuration).toBe(0);
      expect(driver.getPower(watcher)).toBe(5000);
      expect(driver.getPower(decoy)).toBe(3000);
      expect(driver.getPower(opposing)).toBe(3000);
    },
  );

  it('honors the printed played-this-turn exclusion through a normal hand play', async () => {
    const driver = setup().updateAvailableAp('0', 2);
    const past = addWatcher(driver, '0', 'frontLine', true);
    const recent = addWatcher(driver, '0', 'hand', true);
    const unrestricted = addWatcher(driver, '0', 'hand');
    const drawer = addDrawer(driver, '0', [{ type: 'draw', count: 1 }]);

    await driver.playCard(recent, 'frontLine');
    await driver.playCard(unrestricted, 'frontLine');
    await driver.activateMainAbility(drawer);

    expect(driver.getPower(past)).toBe(4000);
    expect(driver.findCard(past)?.restForDuration).toBe(0);
    expect(driver.getPower(recent)).toBe(3000);
    expect(driver.findCard(recent)?.restForDuration).toBe(1);
    expect(driver.getPower(unrestricted)).toBe(4000);
    expect(driver.findCard(unrestricted)?.restForDuration).toBe(0);
  });

  it.each([0, 2])(
    'triggers only from the confirmed actual hand draw of %i cards',
    async (count) => {
      const driver = setup();
      const watcher = addWatcher(driver, '0');
      const drawer = addDrawer(driver, '0', [
        { type: 'draw', count: 3, drawChoice: { min: 0, max: 3 } },
      ]);

      await driver.activateMainAbility(drawer);
      expect(driver.getPower(watcher)).toBe(3000);
      await driver.submitDrawChoice(count, '0');

      expect(driver.field('0').hand).toHaveLength(count);
      expect(committedDraws(driver)).toHaveLength(count === 0 ? 0 : 1);
      expect(driver.getPower(watcher)).toBe(count === 0 ? 3000 : 4000);
    },
  );

  it('treats a redirected committed draw as the controller’s own ability draw', async () => {
    const driver = setup();
    const watcher = addWatcher(driver, '0');
    const other = addWatcher(driver, '1');
    driver.addCard(
      createTestCard({
        abilities: [
          {
            id: 'redirect',
            timing: 'duringYourTurn',
            actions: [{ type: 'replacementEffect', effectType: 'drawRedirect' }],
          },
        ],
      }),
      { zone: 'frontLine' },
    );
    const drawer = addDrawer(driver, '0', [
      { type: 'draw', targetPlayer: 'opponent', count: 3, drawChoice: { min: 0, max: 3 } },
    ]);

    await driver.activateMainAbility(drawer);
    await driver.submitDrawChoice(2, '1');

    expect(driver.field('0').hand).toHaveLength(2);
    expect(driver.field('1').hand).toHaveLength(0);
    expect(committedDraws(driver)).toMatchObject([{ playerId: '0', count: 2, reason: 'ability' }]);
    expect(driver.getPower(watcher)).toBe(4000);
    expect(driver.getPower(other)).toBe(3000);
  });

  it('excludes an opponent’s ability and moves to Life from own ability draws', async () => {
    const driver = setup();
    const addBareWatcher = (player: Player) =>
      driver.addCard(
        createTestCard({ power: 3000, abilities: [{ ...authoredWatcher, conditions: [] }] }),
        { player, zone: 'frontLine' },
      );
    const mine = addBareWatcher('0');
    const other = addBareWatcher('1');
    const drawer = addDrawer(driver, '0', [
      { type: 'draw', targetPlayer: 'opponent', count: 1 },
      { type: 'draw', destinationZone: 'life', count: 1 },
    ]);

    await driver.activateMainAbility(drawer);

    expect(committedDraws(driver)).toMatchObject([{ playerId: '1', count: 1, reason: 'ability' }]);
    expect(driver.field('0').life).toHaveLength(4);
    expect(driver.getPower(mine)).toBe(3000);
    expect(driver.getPower(other)).toBe(3000);
  });

  it('excludes normal turn and paid AP draws, and preserves their recipient credit', async () => {
    const driver = setup();
    const watcher = driver.addCard(
      createTestCard({ power: 3000, abilities: [{ ...authoredWatcher, conditions: [] }] }),
      { zone: 'frontLine', player: '0' },
    );
    await driver.advanceTurn('0');
    await driver.advanceTurn('1');
    await driver.payApDraw('0');
    expect(committedDraws(driver)).toMatchObject([
      { playerId: '0', count: 1, reason: 'turnStart' },
      { playerId: '0', count: 1, reason: 'extraDraw' },
    ]);
    expect(driver.field('0').hand).toHaveLength(2);
    expect(driver.getPower(watcher)).toBe(3000);
  });

  it('excludes an own-ability draw during the Attack Phase from the printed Main Phase trigger', async () => {
    const driver = setup();
    const watcher = addWatcher(driver, '0');
    const attacker = addDrawer(driver, '0', [{ type: 'draw', count: 1 }], 'onAttack');

    await driver.attack(attacker);

    expect(committedDraws(driver)).toMatchObject([{ playerId: '0', count: 1, reason: 'ability' }]);
    expect(driver.getPower(watcher)).toBe(3000);
  });
});

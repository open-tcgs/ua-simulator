import { createTestCard, createTestField, GameTestDriver } from './test';
import { describe, expect, it } from 'vitest';
import type { CardAbility, EffectAction } from '../types/actions/publicTypes';
import type { CardsDrawnEvent } from '../types/gameEvent/cardsDrawn';

const redirect = { type: 'replacementEffect', effectType: 'drawRedirect' } as const;
const frontLineProvider: CardAbility = {
  id: 'redirect-draws',
  timing: 'duringYourTurn',
  conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
  actions: [redirect],
};

function createDriver(player: '0' | '1' = '0', ownDeckCount = 5) {
  const makeDeck = (id: string, count: number) =>
    Array.from({ length: count }, (_, index) =>
      createTestCard({ gameCardId: `deck-${id}-${index}` }),
    );
  return new GameTestDriver(undefined, {
    playerField: createTestField({ hand: [], deck: makeDeck('0', ownDeckCount) }),
    playerTwoField: createTestField({ hand: [], deck: makeDeck('1', 5) }),
  })
    .setTurn(player)
    .setLife('0', 5)
    .setLife('1', 5);
}

function addProvider(driver: GameTestDriver, zone: 'frontLine' | 'energyLine' = 'frontLine') {
  return driver.addCard(createTestCard({ abilities: [frontLineProvider] }), { zone });
}

function addDrawer(driver: GameTestDriver, actions: EffectAction[]) {
  return driver.addCard(
    createTestCard({
      name: 'Ability drawer',
      power: 1000,
      abilities: [{ id: 'draw', timing: 'activateMain', actions }],
    }),
    { zone: 'energyLine' },
  );
}

function cardDraws(driver: GameTestDriver) {
  return driver.G.turnHistory.events.filter(
    (event): event is CardsDrawnEvent => event.type === 'cardsDrawn',
  );
}

describe('ability draw redirection through public moves', () => {
  it.each([
    { label: 'automatic draw', action: { type: 'draw', targetPlayer: 'opponent', count: 2 } },
    {
      label: 'fixed draw choice',
      action: { type: 'draw', targetPlayer: 'opponent', count: 2, drawChoice: { min: 2, max: 2 } },
    },
  ] as const)(
    'redirects an $label, credits A01, and completes the next action',
    async ({ action }) => {
      const driver = createDriver();
      addProvider(driver);
      addProvider(driver);
      const drawer = addDrawer(driver, [
        action,
        {
          type: 'modifyBP',
          target: 'self',
          amount: 1000,
          duration: 'turn',
          conditions: [
            { type: 'historyCheck', value: 'cardsDrawnThisTurn', targetField: 'self', count: 2 },
          ],
        },
      ]);

      await driver.activateMainAbility(drawer);

      expect(
        driver
          .field('0')
          .hand.map((card) => card.gameCardId)
          .sort(),
      ).toEqual(['deck-0-3', 'deck-0-4']);
      expect(driver.field('1').hand).toHaveLength(0);
      expect(driver.field('1').deck).toHaveLength(5);
      expect(cardDraws(driver)).toMatchObject([{ playerId: '0', count: 2, reason: 'ability' }]);
      expect(driver.getPower(drawer)).toBe(2000);
    },
  );

  it('keeps the original recipient as chooser and redirects only the confirmed count', async () => {
    const driver = createDriver();
    addProvider(driver);
    const drawer = addDrawer(driver, [
      {
        type: 'draw',
        targetPlayer: 'opponent',
        count: 3,
        drawChoice: { min: 0, max: 3 },
      },
    ]);

    await driver.activateMainAbility(drawer);
    await driver.waitForActivePlayerStage('1', 'drawChoice');
    await expect(driver.submitDrawChoice(2, '0')).rejects.toThrow(/illegal on the public/);
    expect(cardDraws(driver)).toEqual([]);
    await driver.submitDrawChoice(2, '1');

    expect(driver.field('0').hand).toHaveLength(2);
    expect(driver.field('1').hand).toHaveLength(0);
    expect(cardDraws(driver)).toMatchObject([{ playerId: '0', count: 2, reason: 'ability' }]);
  });

  it('keeps a confirmed zero draw out of both hands and history', async () => {
    const driver = createDriver();
    addProvider(driver);
    const drawer = addDrawer(driver, [
      {
        type: 'draw',
        targetPlayer: 'opponent',
        count: 3,
        drawChoice: { min: 0, max: 3 },
      },
    ]);

    await driver.activateMainAbility(drawer);
    await driver.submitDrawChoice(0, '1');

    expect(driver.field('0').hand).toHaveLength(0);
    expect(driver.field('1').hand).toHaveLength(0);
    expect(cardDraws(driver)).toEqual([]);
  });

  it('limits the redirected draw to the controller’s remaining cards with actual recipient credit', async () => {
    const driver = createDriver('0', 1);
    addProvider(driver);
    const drawer = addDrawer(driver, [{ type: 'draw', targetPlayer: 'opponent', count: 3 }]);

    await driver.activateMainAbility(drawer);

    expect(driver.field('0').hand).toHaveLength(1);
    expect(driver.field('1').deck).toHaveLength(5);
    expect(cardDraws(driver)).toMatchObject([{ playerId: '0', count: 1, reason: 'ability' }]);
  });

  it('requires the live provider to meet the printed Front Line condition', async () => {
    const driver = createDriver();
    addProvider(driver, 'energyLine');
    const drawer = addDrawer(driver, [{ type: 'draw', targetPlayer: 'opponent', count: 2 }]);

    await driver.activateMainAbility(drawer);

    expect(driver.field('0').hand).toHaveLength(0);
    expect(driver.field('1').hand).toHaveLength(2);
    expect(cardDraws(driver)).toMatchObject([{ playerId: '1', count: 2, reason: 'ability' }]);
  });

  it.each([
    { label: 'the opponent controls the effect', turn: '0', owner: '1', targetPlayer: 'self' },
    { label: 'the provider is off turn', turn: '1', owner: '0', targetPlayer: 'opponent' },
  ] as const)(
    'keeps a Life Trigger ability draw with its recipient when $label',
    async ({ turn, owner, targetPlayer }) => {
      const driver = createDriver(turn);
      addProvider(driver);
      const attacker = driver.addCard(createTestCard({ restForDuration: 0 }), {
        zone: 'frontLine',
        player: turn,
      });
      const life = driver.addCard(
        createTestCard({
          abilities: [
            {
              id: 'life-draw',
              timing: 'onTrigger',
              actions: [{ type: 'draw', targetPlayer, count: 1 }],
            },
          ],
        }),
        { zone: 'life', player: owner },
      );

      await driver.attack(attacker, turn);
      const before = driver.field('1').hand.length;
      await driver.targetLife(life, owner);
      if (driver.getStoreState(owner).ctx.activePlayers?.[owner] === 'block')
        await driver.skipBlock(owner);

      expect(driver.field('0').hand).toHaveLength(0);
      expect(driver.field('1').hand).toHaveLength(before + 1);
      expect(cardDraws(driver).filter(({ reason }) => reason === 'ability')).toMatchObject([
        { playerId: '1', count: 1, reason: 'ability' },
      ]);
    },
  );

  it('leaves deck-to-Life placement and the opponent’s normal turn draw alone', async () => {
    const driver = createDriver();
    driver.addCard(
      createTestCard({ abilities: [{ ...frontLineProvider, timing: 'continuous' }] }),
      {
        zone: 'frontLine',
      },
    );
    const drawer = addDrawer(driver, [
      { type: 'draw', targetPlayer: 'opponent', destinationZone: 'life', count: 1 },
    ]);
    await driver.activateMainAbility(drawer);

    expect(driver.field('1').life).toHaveLength(6);
    expect(driver.field('0').hand).toHaveLength(0);
    expect(cardDraws(driver)).toEqual([]);
    await driver.advanceTurn('0');

    expect(driver.field('1').hand).toHaveLength(1);
    expect(driver.field('0').hand).toHaveLength(0);
    expect(cardDraws(driver)).toMatchObject([{ playerId: '1', count: 1, reason: 'turnStart' }]);
  });

  it.each<{ label: string; type: 'character' | 'event'; action: EffectAction }>([
    {
      label: 'granted self ability',
      type: 'character',
      action: {
        type: 'gainAbility',
        target: 'self',
        duration: 'turn',
        grantedAbility: { ...frontLineProvider, conditions: [] },
      },
    },
    {
      label: 'player turn grant',
      type: 'event',
      action: { ...redirect, duration: 'turn' },
    },
  ])(
    'applies the $label and expires it before the controller’s next turn',
    async ({ type, action }) => {
      const driver = createDriver();
      const grantor = driver.addCard(
        createTestCard({
          type,
          requiredEnergy: 0,
          apCost: 0,
          abilities: [{ id: 'on-play-grant', timing: 'onPlayed', actions: [action] }],
        }),
        { zone: 'hand' },
      );
      const drawer = addDrawer(driver, [{ type: 'draw', targetPlayer: 'opponent', count: 1 }]);

      await driver.playCard(grantor, 'frontLine');
      expect(driver.isInZone(grantor, type === 'event' ? 'sidelined' : 'frontLine', '0')).toBe(
        true,
      );
      await driver.activateMainAbility(drawer);
      expect(driver.field('0').hand).toHaveLength(1);
      expect(driver.field('1').hand).toHaveLength(0);
      expect(cardDraws(driver)).toMatchObject([{ playerId: '0', count: 1, reason: 'ability' }]);

      await driver.advanceTurn('0');
      await driver.advanceTurn('1');
      const before = driver.field('1').hand.length;
      await driver.activateMainAbility(drawer);
      expect(driver.field('1').hand).toHaveLength(before + 1);
      expect(cardDraws(driver)).toContainEqual(
        expect.objectContaining({
          playerId: '1',
          count: 1,
          reason: 'ability',
        }),
      );
    },
  );
});

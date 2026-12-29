import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from './test';

const scopedLock = { type: 'preventHandPlay', duration: 'turn', cardType: 'event' } as const;
const blanketLock = { type: 'preventHandPlay', duration: 'turn' } as const;

function setup(eventOnly = true) {
  const driver = new GameTestDriver(undefined, {
    playerField: createTestField({ hand: [], deck: [], sidelined: [] }),
    playerTwoField: createTestField({ hand: [], deck: [], sidelined: [] }),
  });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  driver.addCard(
    createTestCard({
      type: 'site',
      abilities: [
        {
          id: 'start-lock',
          timing: 'activateMain',
          actions: [eventOnly ? scopedLock : blanketLock],
        },
      ],
    }),
    { id: 'lock-source', zone: 'energyLine' },
  );
  driver.addCard(createTestCard({ type: 'event' }), { id: 'hand-event', zone: 'hand' });
  driver.addCard(createTestCard(), { id: 'hand-character', zone: 'hand' });
  driver.addCard(createTestCard({ type: 'site' }), { id: 'hand-site', zone: 'hand' });
  driver.addCard(createTestCard(), { id: 'draw-target', zone: 'deck', player: '0' });
  driver.addCard(createTestCard(), { id: 'opponent-draw-target', zone: 'deck', player: '1' });
  return driver;
}

describe('hand-play lock through public moves', () => {
  it('rejects a hand Event before spending AP while allowing a character and a site', async () => {
    const driver = setup();

    await driver.activateMainAbility('lock-source', 'start-lock');
    const apBefore = driver.field('0').apAvailable;
    await expect(driver.playCard('hand-event', 'frontLine')).rejects.toThrow(
      /illegal on the public/,
    );
    expect(driver.field('0').apAvailable).toBe(apBefore);
    expect(driver.isInZone('hand-event', 'hand', '0')).toBe(true);

    await driver.playCard('hand-character', 'frontLine');
    await driver.playCard('hand-site', 'energyLine');
    expect(driver.isInZone('hand-character', 'frontLine', '0')).toBe(true);
    expect(driver.isInZone('hand-site', 'energyLine', '0')).toBe(true);
  });

  it('offers an Event from the sideline while excluding an Event in hand from effect use', async () => {
    const driver = setup();
    driver.addCard(
      createTestCard({
        abilities: [
          {
            id: 'use-an-event',
            timing: 'activateMain',
            actions: [
              {
                type: 'playCard',
                target: 'choice',
                zones: ['hand', 'sidelined'],
                restrictions: { type: 'event' },
                minSelection: 1,
                maxSelection: 1,
                destinationZone: 'frontLine',
              },
            ],
          },
        ],
      }),
      { id: 'event-user', zone: 'frontLine' },
    );
    driver.addCard(
      createTestCard({
        type: 'event',
        abilities: [
          { id: 'draw-by-event', timing: 'onPlayed', actions: [{ type: 'draw', count: 1 }] },
        ],
      }),
      { id: 'sidelined-event', zone: 'sidelined' },
    );

    await driver.activateMainAbility('lock-source', 'start-lock');
    await driver.activateMainAbility('event-user', 'use-an-event');
    expect(driver.resolution?.validTargets).toEqual(['sidelined-event']);
    await expect(driver.pickTarget('hand-event')).rejects.toThrow(/illegal on the public/);
    await driver.pickTargets(['sidelined-event']);

    expect(driver.isInZone('hand-event', 'hand', '0')).toBe(true);
    expect(driver.isInZone('draw-target', 'hand', '0')).toBe(true);
    expect(driver.G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'playedCard',
        cardId: 'sidelined-event',
        originalSourceZone: 'sidelined',
      }),
    );
  });

  it('lets the controller use the Event on their next turn', async () => {
    const driver = setup();
    await driver.activateMainAbility('lock-source', 'start-lock');
    await expect(driver.playCard('hand-event', 'frontLine')).rejects.toThrow(
      /illegal on the public/,
    );

    await driver.advanceTurn('0');
    expect(driver.G.fieldEffects.some((effect) => effect.type === 'playRestriction')).toBe(false);
    await driver.advanceTurn('1');
    await driver.playCard('hand-event', 'frontLine');
    expect(driver.isInZone('hand-event', 'sidelined', '0')).toBe(true);
  });

  it('keeps unscoped actions as a blanket hand-play lock', async () => {
    const driver = setup(false);
    await driver.activateMainAbility('lock-source', 'start-lock');
    for (const id of ['hand-event', 'hand-character', 'hand-site']) {
      await expect(driver.playCard(id, 'energyLine')).rejects.toThrow(/illegal on the public/);
      expect(driver.isInZone(id, 'hand', '0')).toBe(true);
    }
  });
});

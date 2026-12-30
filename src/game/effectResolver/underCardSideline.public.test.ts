import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../test';
import type { CardAbility } from '../../types/actions/publicTypes';

const fromUnder = { type: 'zoneCheck', checkProperty: 'previousZone', value: 'under' } as const;

function makeHost(child: ReturnType<typeof createTestCard>, aliases?: string[]) {
  return createTestCard({
    aliases,
    cardsUnder: [child],
    abilities: [
      {
        id: 'detach',
        timing: 'activateMain',
        actions: [
          {
            type: 'moveToZone',
            target: 'self',
            sourceZone: 'under',
            destinationZone: 'sidelined',
            count: 'all',
          },
        ],
      },
      {
        id: 'retire',
        timing: 'activateMain',
        actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'sidelined' }],
      },
    ],
  });
}

const observer: CardAbility = {
  id: 'recover-detached',
  timing: 'onSidelined',
  optional: true,
  conditions: [
    fromUnder,
    { type: 'isNotSource' },
    { type: 'duringYourTurn' },
    {
      type: 'underCardMovementEvent',
      to: 'sidelined',
      previousVisibility: 'private',
      excludeHostName: 'Isagi Yoichi',
    },
  ],
  actions: [
    {
      type: 'moveToZone',
      target: 'triggeringCard',
      destinationZone: 'under',
      restrictions: { zones: ['sidelined'], targetField: 'self' },
    },
  ],
};

const selfObserver: CardAbility = {
  id: 'play-on-detachment',
  timing: 'onSidelined',
  optional: true,
  cost: { discardRestrictions: { zones: ['hand'] } },
  conditions: [
    fromUnder,
    { type: 'isSource' },
    { type: 'underCardMovementEvent', to: 'sidelined', previousVisibility: 'private' },
  ],
  actions: [
    {
      type: 'playCard',
      target: 'self',
      zones: ['sidelined'],
      destinationZone: 'frontLine',
      playState: 'resting',
    },
  ],
};

function setup() {
  const driver = new GameTestDriver();
  driver.setLife('0', 5).setLife('1', 5);
  return driver;
}

function addDrawingHost(driver: GameTestDriver, visibility: 'private' | 'public') {
  const child = createTestCard({ gameCardId: 'attachment', visibility });
  const host = makeHost(child);
  host.abilities.push({
    id: 'draw-on-departure',
    timing: 'onSidelined',
    conditions: [{ type: 'isSource' }],
    actions: [{ type: 'draw', count: 1 }],
  });
  return driver.addCard(host, { id: 'host', zone: 'energyLine' });
}

describe('committed under-card departures through public moves', () => {
  it.each([true, false])(
    'orders the host draw and attachment retuck from one cleanup, retuck first=%s',
    async (retuckFirst) => {
      const driver = setup();
      const host = addDrawingHost(driver, 'private');
      const watcher = driver.addCard(createTestCard({ abilities: [observer] }), {
        id: 'watcher',
        zone: 'frontLine',
      });
      const draw = driver.addCard(createTestCard(), { id: 'host-draw', zone: 'deck' });
      const decoy = driver.addCard(createTestCard(), { id: 'decoy', zone: 'sidelined' });

      await driver.activateMainAbility(host, 'retire');
      expect(driver.isInZone(host, 'sidelined', '0')).toBe(true);
      expect(driver.isInZone('attachment', 'sidelined', '0')).toBe(true);
      expect(driver.isInZone(draw, 'deck', '0')).toBe(true);
      expect(driver.stage).toBe('orderTriggers');

      const triggers = driver.G.triggerBuffer;
      const retuckOrder = triggers.findIndex(({ sourceCardId }) => sourceCardId === watcher);
      const drawOrder = triggers.findIndex(({ sourceCardId }) => sourceCardId === host);
      expect(triggers).toHaveLength(2);
      expect(triggers[retuckOrder]?.context?.triggeringCardId).toBe('attachment');
      expect(triggers[drawOrder]?.context?.triggeringCardId).toBe(host);
      await driver.chooseTriggerOrder(
        retuckFirst ? [retuckOrder, drawOrder] : [drawOrder, retuckOrder],
      );
      expect(driver.isInZone(draw, 'hand', '0')).toBe(!retuckFirst);
      await driver.confirmOptional(true);

      expect(driver.isInZone(draw, 'hand', '0')).toBe(true);
      expect(driver.isInZone(decoy, 'sidelined', '0')).toBe(true);
      expect(driver.findCard(watcher)?.cardsUnder).toEqual([
        expect.objectContaining({ gameCardId: 'attachment', visibility: 'private' }),
      ]);
    },
  );

  it('resolves an ordinary host draw without ordering when no attachment watcher matched', async () => {
    const driver = setup();
    const host = addDrawingHost(driver, 'public');
    driver.addCard(createTestCard({ abilities: [observer] }), { id: 'watcher', zone: 'frontLine' });
    const draw = driver.addCard(createTestCard(), { id: 'host-draw', zone: 'deck' });

    await driver.activateMainAbility(host, 'retire');
    expect(driver.isInZone(draw, 'hand', '0')).toBe(true);
    expect(driver.isInZone('attachment', 'sidelined', '0')).toBe(true);
    expect(driver.stage).toBe('main');
  });

  it.each(['detach', 'retire'])('recovers only the detached instance after %s', async (method) => {
    const driver = setup();
    const child = createTestCard({ gameCardId: 'attachment', visibility: 'private' });
    const watcher = driver.addCard(createTestCard({ abilities: [observer] }), {
      id: 'watcher',
      zone: 'frontLine',
    });
    const host = driver.addCard(makeHost(child), { id: 'host', zone: 'energyLine' });
    const decoy = driver.addCard(child, { id: 'decoy', zone: 'sidelined' });

    expect((await driver.activateMainAbility(host, method)).applied).toBe(true);
    expect(driver.isInZone('attachment', 'sidelined', '0')).toBe(true);
    expect((await driver.confirmOptional(true)).applied).toBe(true);
    expect(driver.findCard(watcher)?.cardsUnder).toEqual([
      expect.objectContaining({ gameCardId: 'attachment', visibility: 'private' }),
    ]);
    expect(driver.isInZone(decoy, 'sidelined', '0')).toBe(true);
    expect(driver.isInZone(host, method === 'retire' ? 'sidelined' : 'energyLine', '0')).toBe(true);
  });

  it.each([
    { label: 'a face-up card', visibility: 'public' as const, aliases: undefined },
    { label: 'an excluded host alias', visibility: 'hidden' as const, aliases: ['Isagi Yoichi'] },
  ])('ignores $label during stack cleanup', async ({ visibility, aliases }) => {
    const driver = setup();
    const child = createTestCard({ gameCardId: 'attachment', visibility });
    const watcher = driver.addCard(createTestCard({ abilities: [observer] }), {
      id: 'watcher',
      zone: 'frontLine',
    });
    const host = driver.addCard(makeHost(child, aliases), { id: 'host', zone: 'energyLine' });

    expect((await driver.activateMainAbility(host, 'retire')).applied).toBe(true);
    expect(driver.stage).toBe('main');
    expect(driver.isInZone('attachment', 'sidelined', '0')).toBe(true);
    expect(driver.findCard(watcher)?.cardsUnder ?? []).toHaveLength(0);
  });

  it.each([
    { method: 'detach', withEventLock: false },
    { method: 'retire', withEventLock: true },
  ])('lets the face-down card observe its own $method', async ({ method, withEventLock }) => {
    const driver = setup();
    const child = createTestCard({
      gameCardId: 'attachment',
      visibility: 'hidden',
      requiredEnergy: 0,
      abilities: [selfObserver],
    });
    const host = driver.addCard(makeHost(child), { id: 'host', zone: 'energyLine' });
    const pitch = driver.addCard(createTestCard(), { id: 'pitch', zone: 'hand' });
    if (withEventLock) {
      const lock = driver.addCard(
        createTestCard({
          abilities: [
            {
              id: 'lock-events',
              timing: 'activateMain',
              actions: [{ type: 'preventHandPlay', cardType: 'event', duration: 'turn' }],
            },
          ],
        }),
        { id: 'event-lock', zone: 'energyLine' },
      );
      const handEvent = driver.addCard(createTestCard({ type: 'event' }), {
        id: 'hand-event',
        zone: 'hand',
      });
      expect((await driver.activateMainAbility(lock, 'lock-events')).applied).toBe(true);
      await expect(driver.playCard(handEvent, 'frontLine')).rejects.toThrow(
        /illegal on the public/,
      );
    }

    expect((await driver.activateMainAbility(host, method)).applied).toBe(true);
    expect(driver.isInZone('attachment', 'sidelined', '0')).toBe(true);
    expect(driver.resolution?.isPayingCost).toBe(true);
    expect(driver.resolution?.validTargets).toContain(pitch);
    expect((await driver.pickTargets([pitch])).applied).toBe(true);
    expect(driver.isInZone(pitch, 'sidelined', '0')).toBe(true);
    expect(driver.isInZone('attachment', 'frontLine', '0')).toBe(true);
    expect(driver.findCard('attachment')?.restForDuration).toBeGreaterThan(0);
    expect(driver.G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'playedCard',
        cardId: 'attachment',
        originalSourceZone: 'sidelined',
      }),
    );
  });
});

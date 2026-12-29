import { describe, expect, it } from 'vitest';
import type { PlayCardAction } from '../types/actions/families';
import { createTestCard, GameTestDriver } from './test';

const stateByLine = { frontLine: 'resting', energyLine: 'active' } as const;
const cafe = 'Cafe Shumari';
const lines = ['frontLine', 'energyLine'] as const;

function setup(playState: Partial<PlayCardAction> = { playStateByLine: stateByLine }) {
  const driver = new GameTestDriver(undefined, { stage: 'main', turn: 3 });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  const source = driver.addCard(
    createTestCard({
      name: 'Mei-shaped effect source',
      requiredEnergy: 0,
      apCost: 1,
      abilities: [
        {
          id: 'play-cafe-card',
          timing: 'onPlayed',
          actions: [
            {
              type: 'playCard',
              target: 'choice',
              zones: ['hand'],
              minSelection: 0,
              maxSelection: 1,
              restrictions: { color: ['yellow'], affinity: cafe, energyMax: 3 },
              ...playState,
            },
          ],
        },
      ],
    }),
    { id: 'source', zone: 'hand' },
  );
  const target = driver.addCard(
    createTestCard({
      name: 'Eligible cafe character',
      color: 'yellow',
      affinities: cafe,
      requiredEnergy: 3,
      restForDuration: 2,
      abilities: [
        {
          id: 'draw-on-resting-entry',
          timing: 'onPlayed',
          conditions: [{ type: 'cardExists', restrictions: { isSource: true, isResting: true } }],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    }),
    { id: 'cafe-card', zone: 'hand' },
  );
  const draw = driver.addCard(createTestCard(), { id: 'draw-marker', zone: 'deck' });
  return { driver, source, target, draw };
}

describe('effect play state on the committed placement line', () => {
  it.each(lines)('uses the selected %s with no premature entry or state change', async (line) => {
    const { driver, source, target, draw } = setup();
    await driver.playCard(source, 'energyLine');
    await driver.pickTargets([target]);

    expect(driver.isInZone(target, 'hand', '0')).toBe(true);
    expect(driver.isInZone(draw, 'deck', '0')).toBe(true);
    expect(driver.findCard(target)?.restForDuration).toBe(2);
    expect(driver.G.turnHistory.events).not.toContainEqual(
      expect.objectContaining({ type: 'playedCard', cardId: target }),
    );

    await driver.pickPlacement(line);

    expect(driver.isInZone(target, line, '0')).toBe(true);
    expect(driver.findCard(target)?.restForDuration).toBe(line === 'frontLine' ? 1 : 0);
    expect(driver.isInZone(draw, line === 'frontLine' ? 'hand' : 'deck', '0')).toBe(true);
    expect(driver.G.turnHistory.events).toContainEqual(
      expect.objectContaining({ type: 'playedCard', cardId: target, zone: line }),
    );
  });

  it.each([false, true])(
    'uses a full-line replacement with a fixed destination of %s',
    async (fixed) => {
      const { driver, source, target, draw } = setup({
        playStateByLine: stateByLine,
        ...(fixed ? { destinationZone: 'frontLine' } : {}),
      });
      const occupants = Array.from({ length: 4 }, (_, i) =>
        driver.addCard(createTestCard(), { id: `occupant-${i}`, zone: 'frontLine' }),
      );
      await driver.playCard(source, 'energyLine');
      await driver.pickTargets([target]);
      if (!fixed) await driver.pickPlacement('frontLine');

      expect(driver.stage).toBe('pickFieldReplacement');
      expect(driver.isInZone(target, 'hand', '0')).toBe(true);
      expect(driver.findCard(target)?.restForDuration).toBe(2);
      expect(driver.isInZone(draw, 'deck', '0')).toBe(true);
      await driver.pickFieldReplacement(occupants[1]);

      expect(driver.isInZone(occupants[1], 'removal', '0')).toBe(true);
      expect(driver.isInZone(target, 'frontLine', '0')).toBe(true);
      expect(driver.findCard(target)?.restForDuration).toBe(1);
      expect(driver.isInZone(draw, 'hand', '0')).toBe(true);
    },
  );

  it('applies the state on the authored fixed destination of an ordinary effect play', async () => {
    const { driver, source, target } = setup({
      playStateByLine: stateByLine,
      destinationZone: 'frontLine',
    });
    await driver.playCard(source, 'energyLine');
    await driver.pickTargets([target]);

    expect(driver.isInZone(target, 'frontLine', '0')).toBe(true);
    expect(driver.findCard(target)?.restForDuration).toBe(1);
  });

  it('keeps the card unchanged when placement is cancelled and excludes Events', async () => {
    const { driver, source, target } = setup();
    const event = driver.addCard(
      createTestCard({ type: 'event', color: 'yellow', affinities: cafe, requiredEnergy: 0 }),
      { id: 'eligible-event', zone: 'hand' },
    );
    await driver.playCard(source, 'energyLine');

    expect(driver.resolution?.validTargets).toContain(target);
    expect(driver.resolution?.validTargets).not.toContain(event);
    await driver.pickTargets([target]);
    await driver.cancelPlacement();

    expect(driver.isInZone(target, 'hand', '0')).toBe(true);
    expect(driver.findCard(target)?.restForDuration).toBe(2);
    expect(driver.G.turnHistory.events).not.toContainEqual(
      expect.objectContaining({ type: 'playedCard', cardId: target }),
    );
  });

  it('uses the ordinary active entry default on an unspecified line', async () => {
    const { driver, source, target } = setup({ playStateByLine: { energyLine: 'resting' } });
    await driver.playCard(source, 'energyLine');
    await driver.pickTargets([target]);
    await driver.pickPlacement('frontLine');

    expect(driver.isInZone(target, 'frontLine', '0')).toBe(true);
    expect(driver.findCard(target)?.restForDuration).toBe(0);
  });

  it('preserves fixed resting state on either placement when no line policy is authored', async () => {
    for (const zone of ['frontLine', 'energyLine'] as const) {
      const { driver, source, target } = setup({ playState: 'resting' });
      await driver.playCard(source, 'energyLine');
      await driver.pickTargets([target]);
      await driver.pickPlacement(zone);

      expect(driver.isInZone(target, zone, '0')).toBe(true);
      expect(driver.findCard(target)?.restForDuration).toBe(1);
    }
  });
});

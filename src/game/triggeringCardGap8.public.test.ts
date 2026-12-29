import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';
import { CardAbilitySchema } from '@core-types';
import type { CardAbility } from '@core-types';

function buildDriver(eventAbility: CardAbility) {
  expect(CardAbilitySchema.safeParse(eventAbility).success).toBe(true);
  const driver = new GameTestDriver();
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);

  const eventA = driver.addCard(
    createTestCard({
      name: 'Identical Event',
      abilities: [eventAbility],
      restForDuration: 0,
    }),
    { id: 'triggering-event-a', zone: 'frontLine', player: '0' },
  );
  const eventB = driver.addCard(
    createTestCard({
      name: 'Identical Event',
      abilities: [eventAbility],
    }),
    { id: 'triggering-event-b', zone: 'frontLine', player: '0' },
  );
  const source = driver.addCard(
    createTestCard({
      name: 'Event Sideliner',
      abilities: [
        {
          id: 'gap8-sideline-event',
          timing: 'activateMain',
          actions: [
            {
              type: 'moveToZone',
              target: 'choice',
              destinationZone: 'sidelined',
              restrictions: {
                zones: ['frontLine'],
                cardId: [eventA, eventB],
              },
            },
          ],
        },
      ],
    }),
    { id: 'event-sideliner', zone: 'frontLine', player: '0' },
  );

  return { driver, eventA, eventB, source };
}

describe('gap8 triggeringCard public flow', () => {
  it('keeps the exact event identity through AP payment and automatic movement', async () => {
    const { driver, eventA, eventB, source } = buildDriver({
      id: 'gap8-auto-topdeck',
      timing: 'onSidelined',
      cost: { ap: 1 },
      actions: [
        {
          type: 'moveToZone',
          target: 'triggeringCard',
          destinationZone: 'deck',
          moveLocation: 'top',
        },
      ],
    });

    await driver.activateMainAbility(source, 'gap8-sideline-event');
    expect(driver.resolution?.validTargets).toEqual([eventA, eventB]);
    await driver.pickTarget(eventA);
    await driver.confirmAbilityTargets();

    expect(driver.isInZone(eventA, 'deck', '0')).toBe(true);
    expect(driver.isInZone(eventB, 'frontLine', '0')).toBe(true);
    expect(driver.field('0').apAvailable).toBe(2);
  });

  it.each([0, 1])('preserves an explicit %s-card interactive selection', async (count) => {
    const { driver, eventA, eventB, source } = buildDriver({
      id: `gap8-interactive-${count}`,
      timing: 'onSidelined',
      optional: true,
      cost: { ap: 1 },
      actions: [
        {
          type: 'switchState',
          target: 'triggeringCard',
          state: 'resting',
          isInteractive: true,
          restrictions: { minSelection: 0, maxSelection: 1 },
        },
      ],
    });

    await driver.activateMainAbility(source, 'gap8-sideline-event');
    await driver.pickTarget(eventA);
    await driver.confirmAbilityTargets();
    expect(driver.resolution?.ability?.id).toBe(`gap8-interactive-${count}`);
    await driver.confirmOptional(true);
    expect(driver.resolution?.validTargets).toEqual([eventA]);

    if (count === 1) await driver.pickTarget(eventA);
    await driver.confirmAbilityTargets();

    expect(driver.isInZone(eventA, 'sidelined', '0')).toBe(true);
    expect(driver.isInZone(eventB, 'frontLine', '0')).toBe(true);
    expect(driver.findCard(eventA)?.restForDuration).toBe(count === 1 ? 1 : 0);
  });

  it('rejects a forged duplicate target from the interactive event-card prompt', async () => {
    const { driver, eventA, eventB, source } = buildDriver({
      id: 'gap8-interactive-forged',
      timing: 'onSidelined',
      optional: true,
      actions: [
        {
          type: 'switchState',
          target: 'triggeringCard',
          state: 'active',
          isInteractive: true,
          restrictions: { minSelection: 0, maxSelection: 1 },
        },
      ],
    });

    await driver.activateMainAbility(source, 'gap8-sideline-event');
    await driver.pickTarget(eventA);
    await driver.confirmAbilityTargets();
    const forged = await driver.runtime?.pickAbilityTarget(eventB, '0');
    expect(forged?.applied).toBe(false);
    expect(driver.isInZone(eventA, 'sidelined', '0')).toBe(true);
  });
});

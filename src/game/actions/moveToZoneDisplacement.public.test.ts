import { describe, expect, it } from 'vitest';
import type { CardAbility } from '../../types/actions/publicTypes';
import { createTestCard, GameTestDriver } from '../test';

/**
 * moveToZone.saveDisplacedResultAs records only the field cards that were
 * placed into removal so a paused move could finish onto a full line. It must
 * never overwrite the ordinary saveResultAs arrivals.
 */
function setupDisplacement(targetCount: number, occupied: number, redirectFirst = false) {
  const driver = new GameTestDriver();
  driver.setLife('0', 5).setLife('1', 5);
  const ids = Array.from({ length: targetCount }, (_, i) => `moving-${i}`);
  const ability: CardAbility = {
    id: 'track-displacement',
    timing: 'activateMain',
    actions: [
      {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'energyLine',
        saveResultAs: 'moved',
        saveDisplacedResultAs: 'displaced',
        restrictions: {
          zones: ['sidelined'],
          targetField: 'self',
          cardId: ids,
          minSelection: targetCount,
          maxSelection: targetCount,
        },
      },
      // Pause on a follow-up prompt so the saved results can be inspected.
      {
        type: 'chooseTarget',
        target: 'choice',
        count: 1,
        restrictions: { cardId: 'source', zones: ['frontLine'], targetField: 'self' },
      },
    ],
  };
  driver.addCard(createTestCard({ abilities: [ability] }), { id: 'source', zone: 'frontLine' });
  for (const id of ids) driver.addCard(createTestCard(), { id, zone: 'sidelined' });
  for (let i = 0; i < occupied; i++)
    driver.addCard(
      createTestCard(redirectFirst && i === 0 ? { limitOverflowDestination: 'sidelined' } : {}),
      { id: `energy-${i}`, zone: 'energyLine' },
    );
  return { driver, ability, ids };
}

describe('moveToZone saveDisplacedResultAs', () => {
  it('saves only actual removals when a selected occupant redirects to the sideline', async () => {
    const { driver, ability, ids } = setupDisplacement(2, 4, true);
    await driver.activateMainAbility('source', ability.id);
    await driver.pickTargets(ids);
    await driver.pickFieldReplacement('energy-0');
    await driver.pickFieldReplacement('energy-1');
    expect(driver.isInZone('energy-0', 'sidelined', '0')).toBe(true);
    expect(driver.resolution?.savedActionResults).toMatchObject({
      moved: ids,
      displaced: ['energy-1'],
    });
  });

  it('records every removal across consecutive full-line replacements', async () => {
    const { driver, ability, ids } = setupDisplacement(2, 4);
    await driver.activateMainAbility('source', ability.id);
    await driver.pickTargets(ids);

    expect(driver.stage).toBe('pickFieldReplacement');
    await driver.pickFieldReplacement('energy-0');
    expect(driver.stage).toBe('pickFieldReplacement');
    await driver.pickFieldReplacement('energy-1');

    expect(driver.stage).toBe('pickAbilityTarget');
    expect(driver.resolution?.actionIndex).toBe(1);
    expect(driver.resolution?.savedActionResults).toMatchObject({
      moved: ids,
      displaced: ['energy-0', 'energy-1'],
    });
    expect(driver.field('0').removal.map((c) => c.gameCardId)).toEqual(['energy-0', 'energy-1']);
  });

  it('records only the replacement when earlier targets fit without displacement', async () => {
    const { driver, ability, ids } = setupDisplacement(2, 3);
    await driver.activateMainAbility('source', ability.id);
    await driver.pickTargets(ids);

    expect(driver.stage).toBe('pickFieldReplacement');
    await driver.pickFieldReplacement('energy-2');

    expect(driver.stage).toBe('pickAbilityTarget');
    expect(driver.resolution?.savedActionResults).toMatchObject({
      moved: ids,
      displaced: ['energy-2'],
    });
  });

  it('leaves the displaced result empty when the line has room', async () => {
    const { driver, ability, ids } = setupDisplacement(2, 1);
    await driver.activateMainAbility('source', ability.id);
    await driver.pickTargets(ids);

    expect(driver.stage).toBe('pickAbilityTarget');
    expect(driver.resolution?.savedActionResults).toMatchObject({ moved: ids, displaced: [] });
    expect(driver.field('0').removal).toHaveLength(0);
  });

  it('leaves both results empty when the replacement and placement are cancelled', async () => {
    const { driver, ability, ids } = setupDisplacement(1, 4);
    await driver.activateMainAbility('source', ability.id);
    await driver.pickTargets(ids);

    expect(driver.stage).toBe('pickFieldReplacement');
    await driver.cancelFieldReplacement();
    await driver.cancelPlacement();

    expect(driver.stage).toBe('pickAbilityTarget');
    expect(driver.resolution?.actionIndex).toBe(1);
    expect(driver.resolution?.savedActionResults).toMatchObject({ moved: [], displaced: [] });
    expect(driver.field('0').removal).toHaveLength(0);
    expect(driver.field('0').energyLine).toHaveLength(4);
    expect(driver.isInZone(ids[0], 'sidelined', '0')).toBe(true);
  });

  it('keeps the earlier displacement when a later target is cancelled', async () => {
    const { driver, ability, ids } = setupDisplacement(2, 4);
    await driver.activateMainAbility('source', ability.id);
    await driver.pickTargets(ids);

    await driver.pickFieldReplacement('energy-0');
    expect(driver.stage).toBe('pickFieldReplacement');
    await driver.cancelFieldReplacement();
    await driver.cancelPlacement();

    expect(driver.stage).toBe('pickAbilityTarget');
    expect(driver.resolution?.savedActionResults).toMatchObject({
      moved: [ids[0]],
      displaced: ['energy-0'],
    });
    expect(driver.isInZone(ids[1], 'sidelined', '0')).toBe(true);
  });
});

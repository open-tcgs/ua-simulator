import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';

describe('private group under transfer public path', () => {
  it('moves a selected host and its private children directly under the source', async () => {
    const driver = new GameTestDriver();
    driver.setLife('0', 5).setLife('1', 5).setTurn('0');
    const source = driver.addCard(
      createTestCard({
        gameCardId: 'transfer-source',
        restForDuration: 0,
        abilities: [
          {
            id: 'transfer-private-group',
            timing: 'activateMain',
            cost: { resting: true },
            actions: [
              {
                type: 'placeUnder',
                target: 'choice',
                count: 1,
                sourceRestrictions: { zones: ['frontLine'], targetField: 'self' },
                destinationRestrictions: { zones: ['frontLine'], targetField: 'self' },
                destinationTarget: 'source',
                visibility: 'private',
                transferMode: 'privateGroup',
              },
            ],
          },
        ],
      }),
      { id: 'transfer-source', zone: 'frontLine', player: '0' },
    );
    const host = driver.addCard(
      createTestCard({
        gameCardId: 'transfer-host',
        cardsUnder: [
          createTestCard({ gameCardId: 'private-a', visibility: 'private' }),
          createTestCard({ gameCardId: 'private-b', visibility: 'private' }),
        ],
      }),
      { id: 'transfer-host', zone: 'frontLine', player: '0' },
    );

    expect((await driver.activateMainAbility(source)).applied).toBe(true);
    expect((await driver.pickTarget(host)).applied).toBe(true);
    expect((await driver.confirmAbilityTargets()).applied).toBe(true);

    expect(driver.field('0').frontLine.map((card) => card.gameCardId)).toEqual(['transfer-source']);
    const children = driver.field('0').frontLine[0]?.cardsUnder;
    expect(children?.map((card) => card.visibility)).toEqual(['private', 'private', 'private']);
    expect(children?.map((card) => card.gameCardId)).toEqual([
      'transfer-host',
      'private-a',
      'private-b',
    ]);
  });

  it('transfers an actually Raided host while sidelining its face-up base', async () => {
    const driver = new GameTestDriver(undefined, { stage: 'main' });
    driver.setLife('0', 5).setLife('1', 5).setTurn('0').updateAvailableAp('0', 3).addEnergy('0', 4);
    const base = driver.addCard(
      createTestCard({
        name: 'REAL RAID BASE',
        requiredEnergy: 1,
        cardsUnder: [createTestCard({ gameCardId: 'real-raid-private', visibility: 'private' })],
      }),
      { id: 'real-raid-base', zone: 'frontLine', player: '0' },
    );
    const top = driver.addCard(
      createTestCard({
        name: 'REAL RAID TOP',
        requiredEnergy: 2,
        raidTargets: ['REAL RAID BASE'],
        keywords: { raid: { name: 'raid', value: 1 } },
      }),
      { id: 'real-raid-top', zone: 'hand', player: '0' },
    );
    const source = driver.addCard(
      createTestCard({
        gameCardId: 'real-raid-source',
        restForDuration: 0,
        abilities: [
          {
            id: 'transfer-real-raid-group',
            timing: 'activateMain',
            cost: { resting: true },
            actions: [
              {
                type: 'placeUnder',
                target: 'choice',
                count: 1,
                sourceRestrictions: { zones: ['frontLine'], targetField: 'self' },
                destinationRestrictions: { zones: ['frontLine'], targetField: 'self' },
                destinationTarget: 'source',
                visibility: 'private',
                transferMode: 'privateGroup',
              },
            ],
          },
        ],
      }),
      { id: 'real-raid-source', zone: 'frontLine', player: '0' },
    );

    await driver.raidCard(top, base, 'frontLine');
    expect(driver.findCard(top)?.isRaided).toBe(true);

    expect((await driver.activateMainAbility(source)).applied).toBe(true);
    expect((await driver.pickTarget(top)).applied).toBe(true);
    expect((await driver.confirmAbilityTargets()).applied).toBe(true);

    expect(driver.isInZone(base, 'sidelined', '0')).toBe(true);
    expect(driver.isInZone(top, 'sidelined', '0')).toBe(false);
    expect(driver.field('0').frontLine[0]?.cardsUnder?.map((card) => card.gameCardId)).toEqual([
      top,
      'real-raid-private',
    ]);
    expect(driver.findCard(top)?.isRaided).toBe(false);
    const ids = driver
      .field('0')
      .sidelined.concat(driver.field('0').frontLine)
      .flatMap((card) => [
        card.gameCardId,
        ...(card.cardsUnder ?? []).map((child) => child.gameCardId),
      ]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

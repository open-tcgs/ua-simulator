import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from './test';
import { CardAbilitySchema } from '../types/actions/schemas';
import { getValidRaidTopTransferTargets } from './effectResolver/queries/raidTopTransfer';

function setupTransfer() {
  const driver = new GameTestDriver(undefined, {
    stage: 'main',
    turn: 3,
    playerField: createTestField({ hand: [], deck: [] }),
    playerTwoField: createTestField({ hand: [], deck: [] }),
  });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  for (let i = 0; i < 5; i++) {
    driver.addCard(createTestCard(), { id: `transfer-draw-${i}`, zone: 'deck' });
    driver.addCard(createTestCard(), { id: `transfer-opp-draw-${i}`, zone: 'deck', player: '1' });
  }
  const oldBase = driver.addCard(
    createTestCard({
      name: 'ZERO-ONE Base A',
      restForDuration: 0,
      abilities: [
        {
          id: 'old-base-must-not-replay',
          timing: 'onPlayed',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
      cardsUnder: [createTestCard({ gameCardId: 'old-private', visibility: 'private' })],
    }),
    { id: 'old-base', zone: 'frontLine' },
  );
  const newBase = driver.addCard(
    createTestCard({
      name: 'ZERO-ONE Base B',
      restForDuration: 0,
      cardsUnder: [createTestCard({ gameCardId: 'new-private', visibility: 'private' })],
    }),
    { id: 'new-base', zone: 'frontLine' },
  );
  const ability = CardAbilitySchema.parse({
    id: 'realizing-transfer',
    timing: 'onAttackEnd',
    optional: true,
    conditions: [{ type: 'isRaided' }],
    actions: [
      {
        type: 'transferRaidTop',
        target: 'choice',
        restrictions: { name: ['ZERO-ONE Base A', 'ZERO-ONE Base B'] },
      },
    ],
  });
  const top = driver.addCard(
    createTestCard({
      name: 'REALIZING HOPPER',
      cardsUnder: [createTestCard({ gameCardId: 'top-private', visibility: 'private' })],
      power: 4000,
      requiredEnergy: 0,
      raidTargets: ['ZERO-ONE Base A', 'ZERO-ONE Base B'],
      abilities: [
        {
          id: 'transfer-raid-ready',
          timing: 'onPlayed',
          conditions: [{ type: 'isRaided' }],
          actions: [{ type: 'switchState', target: 'self', state: 'active' }],
        },
        {
          id: 'transfer-on-play-bonus',
          timing: 'onPlayed',
          actions: [{ type: 'modifyBP', target: 'self', amount: 1000, duration: 'turn' }],
        },
        {
          id: 'transfer-repeat-when-played',
          timing: 'activateMain',
          actions: [
            { type: 'switchState', target: 'self', state: 'resting' },
            { type: 'triggerAbility', target: 'self', abilityTiming: 'onPlayed' },
          ],
        },
        ability,
      ],
      keywords: { raid: { name: 'raid', value: 1 } },
    }),
    { id: 'transfer-top', zone: 'hand' },
  );
  return { driver, top, oldBase, newBase };
}

describe('direct Raid top transfer at attack end', () => {
  it('collects a front-line Raid observer from the destination base', async () => {
    const { driver, top, oldBase, newBase } = setupTransfer();
    driver.G.fieldEffects.push({
      type: 'resolvedAbilityGrant',
      targetCardId: newBase,
      sourceCardId: newBase,
      playerId: '0',
      duration: 'turn',
      ability: {
        id: 'covered-base-observer',
        timing: 'onPlayed',
        optional: true,
        triggerZones: ['frontLine'],
        conditions: [
          { type: 'isNotSource' },
          { type: 'zoneCheck', value: 'frontLine' },
          {
            type: 'triggeringCardMatch',
            restrictions: { isRaided: true, targetField: 'self', raidBaseName: 'ZERO-ONE Base B' },
          },
        ],
        actions: [{ type: 'draw', count: 1 }],
      },
    });
    driver.G.fieldEffects.push({
      type: 'resolvedAbilityGrant',
      targetCardId: newBase,
      sourceCardId: newBase,
      playerId: '0',
      duration: 'turn',
      ability: {
        id: 'covered-base-when-raided-on',
        timing: 'whenRaidedOn',
        optional: true,
        actions: [{ type: 'draw', count: 1 }],
      },
    });
    const handBefore = await prepareTransfer(driver, top, oldBase, newBase);
    await driver.pickTarget(newBase);
    await driver.confirmAbilityTargets();

    expect(driver.stage).toBe('orderTriggers');
    expect(driver.G.triggerBuffer.map(({ ability }) => ability.id)).toEqual([
      'transfer-on-play-bonus',
      'covered-base-observer',
      'covered-base-when-raided-on',
    ]);
    await driver.chooseTriggerOrder([2, 1, 0]);
    expect(driver.resolution?.ability?.id).toBe('covered-base-when-raided-on');
    await driver.confirmOptional(true);
    expect(driver.resolution?.ability?.id).toBe('covered-base-observer');
    await driver.confirmOptional(true);
    expect(driver.field('0').hand).toHaveLength(handBefore + 2);
  });

  it('collects a granted trigger from the destination base before transfer clears it', async () => {
    const { driver, top, oldBase, newBase } = setupTransfer();
    driver.G.fieldEffects.push({
      type: 'resolvedAbilityGrant',
      targetCardId: newBase,
      sourceCardId: newBase,
      playerId: '0',
      duration: 'turn',
      ability: {
        id: 'transfer-base-grant',
        timing: 'whenRaidedOn',
        optional: true,
        actions: [{ type: 'draw', count: 1 }],
      },
    });
    const handBefore = await prepareTransfer(driver, top, oldBase, newBase);
    expect(driver.findCard(newBase)?.tempAbilities?.map(({ id }) => id)).toContain(
      'transfer-base-grant',
    );
    await driver.pickTarget(newBase);
    await driver.confirmAbilityTargets();
    expect(driver.stage).toBe('orderTriggers');
    expect(driver.G.triggerBuffer.map(({ ability }) => ability.id)).toEqual([
      'transfer-on-play-bonus',
      'transfer-base-grant',
    ]);
    await driver.chooseTriggerOrder([1, 0]);
    expect(driver.resolution?.ability?.id).toBe('transfer-base-grant');
    expect((await driver.confirmOptional(true)).applied).toBe(true);
    expect(driver.field('0').hand).toHaveLength(handBefore + 1);
    expect(
      driver.G.fieldEffects.some(
        (effect) => effect.type === 'resolvedAbilityGrant' && effect.targetCardId === newBase,
      ),
    ).toBe(false);
  });

  it('replays the When Played bonus without readying the Raid top', async () => {
    const { driver, top, oldBase } = setupTransfer();
    expect((await driver.raidCard(top, oldBase, 'frontLine')).applied).toBe(true);
    expect(driver.findCard(top)?.restForDuration).toBe(0);
    expect(driver.getPower(top)).toBe(5000);

    expect((await driver.activateMainAbility(top, 'transfer-repeat-when-played')).applied).toBe(
      true,
    );
    expect(driver.getPower(top)).toBe(6000);
    expect(driver.findCard(top)?.restForDuration).toBe(1);
  });

  it('restores the old base and Raids the exact top onto another active host without transit', async () => {
    const { driver, top, oldBase, newBase } = setupTransfer();
    const handBeforeTransfer = await prepareTransfer(driver, top, oldBase, newBase);
    await driver.pickTarget(newBase);
    await driver.confirmAbilityTargets();
    expect(driver.isInZone(oldBase, 'frontLine', '0')).toBe(true);
    expect(driver.findCard(oldBase)?.cardsUnder?.map((card) => card.gameCardId)).toEqual([
      'top-private',
      'old-private',
    ]);
    expect(driver.findCard(top)?.raidedCard).toBe(newBase);
    expect(driver.findCard(top)?.cardsUnder?.map((card) => card.gameCardId)).toEqual([
      newBase,
      'new-private',
    ]);
    expect(driver.findCard(top)?.restForDuration).toBe(0);
    expect(driver.getPower(top)).toBe(5000);
    expect(driver.findCard(oldBase)?.restForDuration).toBe(1);
    expect(
      driver.G.turnHistory.events.filter(
        (event) => event.type === 'playedCard' && event.cardId === top && event.isRaid,
      ),
    ).toMatchObject([{ phase: 'main' }, { phase: 'attack' }]);
    expect(driver.field('0').hand.length).toBe(handBeforeTransfer);
    expect(
      driver.G.turnHistory.events
        .filter((event) => event.type === 'movedToZone' && event.cardId === top)
        .some(
          (event) =>
            event.type === 'movedToZone' && ['hand', 'sidelined', 'deck'].includes(event.to),
        ),
    ).toBe(false);
    expect(driver.stage).toBe('combat');
  });

  async function prepareTransfer(
    driver: GameTestDriver,
    top: string,
    oldBase: string,
    newBase: string,
  ): Promise<number> {
    await driver.raidCard(top, oldBase, 'frontLine');
    await driver.resolveDirectAttack(top, 0);
    expect(driver.resolution?.ability?.id).toBe('realizing-transfer');
    if (driver.stage === 'resolveAbilities') await driver.confirmOptional(true);
    expect(driver.resolution?.validTargets).toEqual([newBase]);
    return driver.field('0').hand.length;
  }
  it('excludes rested, wrong-line, and wrong-name hosts from the direct Raid decision', async () => {
    const { driver, top, oldBase, newBase } = setupTransfer();
    driver.addCard(createTestCard({ name: 'ZERO-ONE Base A', restForDuration: 1 }), {
      id: 'rested-transfer-host',
      zone: 'frontLine',
    });
    driver.addCard(createTestCard({ name: 'ZERO-ONE Base A', restForDuration: 0 }), {
      id: 'energy-transfer-host',
      zone: 'energyLine',
    });
    driver.addCard(createTestCard({ name: 'Wrong base', restForDuration: 0 }), {
      id: 'wrong-transfer-host',
      zone: 'frontLine',
    });
    await driver.raidCard(top, oldBase, 'frontLine');
    expect(
      getValidRaidTopTransferTargets(
        driver.G,
        { type: 'transferRaidTop', target: 'choice' },
        top,
        '0',
      ),
    ).toEqual([newBase]);
  });
  it('leaves the original Raid stack unchanged when declined', async () => {
    const { driver, top, oldBase, newBase } = setupTransfer();
    await driver.raidCard(top, oldBase, 'frontLine');
    await driver.resolveDirectAttack(top, 0);
    await driver.confirmOptional(false);
    expect(driver.findCard(top)?.raidedCard).toBe(oldBase);
    expect(driver.isInZone(newBase, 'frontLine', '0')).toBe(true);
    expect(driver.stage).toBe('combat');
  });
});

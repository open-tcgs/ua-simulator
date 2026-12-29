import { describe, expect, it } from 'vitest';
import type { CardAbility } from '../types/actions/publicTypes';
import { CardAbilitySchema } from '../types/actions/schemas';
import { createTestCard, createTestField, GameTestDriver } from './test';

const taka = (id: string) =>
  createTestCard({
    gameCardId: id,
    name: 'TAKA MEDAL',
    color: 'red',
    requiredEnergy: 0,
    handToSidelineRequiredEnergy: { alternate: { requiredEnergy: 3, color: 'blue' } },
  });

function driverFor(
  selectionRequiredEnergyMin?: number,
  handCost = false,
  savedScalar = false,
  selectionCount = selectionRequiredEnergyMin ? 2 : 1,
  repeatMovement = false,
): GameTestDriver {
  const driver = new GameTestDriver(undefined, {
    stage: 'main',
    turn: 3,
    playerField: createTestField({ hand: [], deck: [] }),
    playerTwoField: createTestField({ hand: [], deck: [] }),
  });
  driver.setLife('0', 5).setLife('1', 5).setTurn('0');
  const ability = createTakaPaymentAbility(
    handCost,
    savedScalar,
    selectionCount,
    selectionRequiredEnergyMin,
  );
  if (repeatMovement) {
    ability.actions.push(
      { type: 'moveToZone', target: 'lastChosen', destinationZone: 'hand' },
      {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'sidelined',
        minSelection: 1,
        maxSelection: 1,
        restrictions: { zones: ['hand'], color: ['blue'], energyMin: 3 },
      },
    );
  }
  driver.addCard(
    createTestCard({
      gameCardId: 'taka-source',
      restForDuration: 0,
      abilities: [CardAbilitySchema.parse(ability)],
    }),
    { id: 'taka-source', zone: 'frontLine' },
  );
  if (handCost) driver.addCard(createTestCard(), { id: 'cost-tail-draw', zone: 'deck' });
  driver.updateResources('0').updateAvailableAp('0', 3);
  return driver;
}

describe('TAKA hand-to-sideline energy profile through public moves', () => {
  it('accepts Blue three for an own ability and leaves printed zero unchanged', async () => {
    const driver = driverFor();
    driver.addCard(taka('taka-accept'), { id: 'taka-accept', zone: 'hand' });

    expect((await driver.activateMainAbility('taka-source')).applied).toBe(true);
    expect((await driver.pickTargets(['taka-accept'])).applied).toBe(true);
    expect(driver.isInZone('taka-accept', 'hand', '0')).toBe(true);
    expect((await driver.confirmOptional(true)).applied).toBe(true);
    expect(driver.isInZone('taka-accept', 'sidelined', '0')).toBe(true);
    expect(driver.findCard('taka-accept')?.requiredEnergy).toBe(0);
  });

  it('declines the alternate and does not mutate the hand card', async () => {
    const driver = driverFor();
    driver.addCard(taka('taka-decline'), { id: 'taka-decline', zone: 'hand' });

    await driver.activateMainAbility('taka-source');
    await driver.pickTargets(['taka-decline']);
    expect((await driver.confirmOptional(false)).applied).toBe(true);
    expect(driver.isInZone('taka-decline', 'hand', '0')).toBe(true);
    expect(driver.isInZone('taka-decline', 'sidelined', '0')).toBe(false);
  });

  it('requires both independent copies to accept Blue three for the group minimum', async () => {
    const driver = driverFor(6);
    driver.addCard(taka('taka-a'), { id: 'taka-a', zone: 'hand' });
    driver.addCard(taka('taka-b'), { id: 'taka-b', zone: 'hand' });

    await driver.activateMainAbility('taka-source');
    await driver.pickTargets(['taka-a', 'taka-b']);
    await driver.confirmOptional(true);
    await driver.confirmOptional(true);
    expect(driver.isInZone('taka-a', 'sidelined', '0')).toBe(true);
    expect(driver.isInZone('taka-b', 'sidelined', '0')).toBe(true);
    const declined = driverFor(6);
    for (const id of ['taka-a', 'taka-b']) declined.addCard(taka(id), { id, zone: 'hand' });
    await declined.activateMainAbility('taka-source');
    await declined.pickTargets(['taka-a', 'taka-b']);
    await declined.confirmOptional(true);
    await declined.confirmOptional(false);
    for (const id of ['taka-a', 'taka-b']) expect(declined.isInZone(id, 'hand', '0')).toBe(true);
  });

  it('uses the chosen profile for a saved required-energy comparison', async () => {
    const driver = driverFor(undefined, false, true);
    driver.addCard(taka('taka-scalar'), { id: 'taka-scalar', zone: 'hand' });

    await driver.activateMainAbility('taka-source');
    await driver.submitScalarChoice(3);
    await driver.pickTargets(['taka-scalar']);
    await driver.confirmOptional(true);
    expect(driver.isInZone('taka-scalar', 'sidelined', '0')).toBe(true);
  });

  it('accepts an OOO three-card group under the chosen scalar', async () => {
    const driver = driverFor(9, false, true, 3);
    driver.addCard(
      createTestCard({ gameCardId: 'ooo-a', name: 'OOO A', color: 'blue', requiredEnergy: 3 }),
      { id: 'ooo-a', zone: 'hand' },
    );
    driver.addCard(
      createTestCard({ gameCardId: 'ooo-b', name: 'OOO B', color: 'blue', requiredEnergy: 3 }),
      { id: 'ooo-b', zone: 'hand' },
    );
    driver.addCard(taka('taka-ooo'), { id: 'taka-ooo', zone: 'hand' });

    await driver.activateMainAbility('taka-source');
    await driver.submitScalarChoice(3);
    await driver.pickTargets(['ooo-a', 'ooo-b', 'taka-ooo']);
    await driver.confirmOptional(true);
    expect(driver.isInZone('ooo-a', 'sidelined', '0')).toBe(true);
    expect(driver.isInZone('ooo-b', 'sidelined', '0')).toBe(true);
    expect(driver.isInZone('taka-ooo', 'sidelined', '0')).toBe(true);
  });

  it('declining TAKA leaves an otherwise valid OOO three-card group unmoved', async () => {
    const driver = driverFor(9, false, true, 3);
    driver.addCard(
      createTestCard({ gameCardId: 'ooo-c', name: 'OOO C', color: 'blue', requiredEnergy: 3 }),
      { id: 'ooo-c', zone: 'hand' },
    );
    driver.addCard(
      createTestCard({ gameCardId: 'ooo-d', name: 'OOO D', color: 'blue', requiredEnergy: 3 }),
      { id: 'ooo-d', zone: 'hand' },
    );
    driver.addCard(taka('taka-ooo-decline'), { id: 'taka-ooo-decline', zone: 'hand' });

    await driver.activateMainAbility('taka-source');
    await driver.submitScalarChoice(3);
    await driver.pickTargets(['ooo-c', 'ooo-d', 'taka-ooo-decline']);
    await driver.confirmOptional(false);
    expect(driver.isInZone('ooo-c', 'hand', '0')).toBe(true);
    expect(driver.isInZone('ooo-d', 'hand', '0')).toBe(true);
    expect(driver.isInZone('taka-ooo-decline', 'hand', '0')).toBe(true);
  });

  it('asks again when the same card returns to hand before a later action', async () => {
    const driver = driverFor(undefined, false, false, 1, true);
    driver.addCard(taka('taka-repeat'), { id: 'taka-repeat', zone: 'hand' });
    await driver.activateMainAbility('taka-source');
    await driver.pickTargets(['taka-repeat']);
    await driver.confirmOptional(true);
    expect(driver.isInZone('taka-repeat', 'hand', '0')).toBe(true);
    await driver.pickTargets(['taka-repeat']);
    expect(driver.resolution?.pendingHandToSidelineEnergyDecision?.cardId).toBe('taka-repeat');
    expect(driver.isInZone('taka-repeat', 'hand', '0')).toBe(true);
    await driver.confirmOptional(true);
    expect(driver.isInZone('taka-repeat', 'sidelined', '0')).toBe(true);
    expect(driver.G.pendingAbilities).toHaveLength(0);
  });

  it('keeps ordinary opponent-hand movement on printed matching', async () => {
    const driver = new GameTestDriver(undefined, {
      stage: 'main',
      turn: 3,
      playerField: createTestField({ hand: [], deck: [] }),
      playerTwoField: createTestField({ hand: [], deck: [] }),
    });
    driver.setLife('0', 5).setLife('1', 5).setTurn('0');
    const opponent = driver.addCard(createTestCard({ color: 'blue', requiredEnergy: 3 }), {
      id: 'opponent-hand-card',
      zone: 'hand',
      player: '1',
    });
    driver.addCard(
      createTestCard({
        gameCardId: 'opponent-move-source',
        restForDuration: 0,
        abilities: [
          {
            id: 'move-opponent-hand',
            timing: 'activateMain',
            cost: { resting: true },
            actions: [
              {
                type: 'moveToZone',
                target: 'choice',
                destinationZone: 'sidelined',
                minSelection: 1,
                maxSelection: 1,
                restrictions: {
                  targetField: 'opponent',
                  zones: ['hand'],
                  color: ['blue'],
                  energyMin: 3,
                },
              },
            ],
          },
        ],
      }),
      { id: 'opponent-move-source', zone: 'frontLine', player: '0' },
    );
    driver.updateResources('0');
    await driver.activateMainAbility('opponent-move-source');
    await driver.pickTargets([opponent]);
    expect(driver.isInZone(opponent, 'sidelined', '1')).toBe(true);
  });

  it('accepts the same alternate profile for an own ability hand cost', async () => {
    const driver = driverFor(undefined, true);
    driver.addCard(taka('taka-cost'), { id: 'taka-cost', zone: 'hand' });

    expect(driver.field('0').apAvailable).toBe(3);
    await driver.activateMainAbility('taka-source');
    await driver.pickTargets(['taka-cost']);
    expect((await driver.confirmOptional(true)).applied).toBe(true);
    expect(driver.field('0').apAvailable).toBe(2);
    expect(driver.isInZone('taka-cost', 'sidelined', '0')).toBe(true);
    expect(driver.isInZone('cost-tail-draw', 'hand', '0')).toBe(true);
    expect(driver.G.pendingAbilities).toHaveLength(0);
  });

  it('declining an alternate hand cost can recover and accept without double-spending AP', async () => {
    const driver = driverFor(undefined, true);
    driver.addCard(taka('taka-cost-decline'), { id: 'taka-cost-decline', zone: 'hand' });

    await driver.activateMainAbility('taka-source');
    await driver.pickTargets(['taka-cost-decline']);
    expect((await driver.confirmOptional(false)).applied).toBe(true);
    expect(driver.field('0').apAvailable).toBe(3);
    expect(driver.isInZone('taka-cost-decline', 'hand', '0')).toBe(true);
    expect(driver.isInZone('taka-cost-decline', 'sidelined', '0')).toBe(false);

    await driver.pickTargets(['taka-cost-decline']);
    expect((await driver.confirmOptional(true)).applied).toBe(true);
    expect(driver.field('0').apAvailable).toBe(2);
    expect(driver.isInZone('taka-cost-decline', 'sidelined', '0')).toBe(true);
    expect(driver.isInZone('cost-tail-draw', 'hand', '0')).toBe(true);
    expect(driver.G.pendingAbilities).toHaveLength(0);
  });
});

function createTakaPaymentAbility(
  handCost: boolean,
  savedScalar: boolean,
  selectionCount: number,
  selectionRequiredEnergyMin?: number,
): CardAbility {
  const ability: CardAbility = {
    id: 'move-hand-to-sideline',
    timing: 'activateMain',
    cost: handCost
      ? {
          ap: 1,
          placeFromHandToSideline: true,
          sidelineCount: 1,
          discardRestrictions: { zones: ['hand'], color: ['blue'], energyMin: 3 },
        }
      : { resting: true },
    actions: handCost
      ? [{ type: 'draw', count: 1 }]
      : [
          ...(savedScalar
            ? [{ type: 'chooseScalar' as const, resultKey: 'chosen-energy', min: 0, max: 8 }]
            : []),
          {
            type: 'moveToZone' as const,
            target: 'choice' as const,
            destinationZone: 'sidelined' as const,
            minSelection: selectionCount,
            maxSelection: selectionCount,
            restrictions: {
              zones: ['hand'],
              color: ['blue'],
              energyMin: 3,
              selectionRequiredEnergyMin,
              ...(savedScalar
                ? { matchesSavedScalarRequiredEnergy: { resultKey: 'chosen-energy' } }
                : {}),
            },
          },
        ],
  };
  return ability;
}

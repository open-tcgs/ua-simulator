import { describe, expect, it } from 'vitest';
import { createTestCard, createTestTurnHistory, GameTestDriver } from './test';

const asuka = createTestCard({
  name: 'Asuka Kazama',
  power: 2500,
  requiredEnergy: 0,
  restForDuration: 0,
  abilities: [
    {
      id: 'bp-per-own-line-move',
      timing: 'continuous',
      actions: [
        {
          type: 'modifyBP',
          target: 'self',
          dynamicCount: { source: 'sourceLineMovesThisTurn', baseValue: 0, perCount: 1000 },
        },
      ],
    },
    {
      id: 'draw-on-attack-at-4000',
      timing: 'onAttack',
      conditions: [{ type: 'cardExists', restrictions: { isSource: true, bpMin: 4000 } }],
      actions: [{ type: 'draw', count: 1 }],
    },
  ],
});

const swapEvent = createTestCard({
  type: 'event',
  requiredEnergy: 0,
  abilities: [
    {
      id: 'swap-lines',
      timing: 'onPlayed',
      actions: [
        {
          type: 'swap',
          target: 'choice',
          targetGroups: [
            { count: 1, restrictions: { zones: ['frontLine'], targetField: 'self' } },
            { count: 1, restrictions: { zones: ['energyLine'], targetField: 'self' } },
          ],
        },
      ],
    },
  ],
});

function setup(player: '0' | '1', zone: 'frontLine' | 'energyLine' = 'energyLine') {
  const driver = new GameTestDriver(undefined, {
    turnHistory: createTestTurnHistory({ canMoveCards: true }),
  });
  driver.setTurn(player).setLife('0', 5).setLife('1', 5).updateAvailableAp(player, 3);
  const sourceId = driver.addCard(asuka, { id: 'asuka', zone, player });
  const copyId = driver.addCard(asuka, { id: 'same-print', zone: 'hand', player });
  const swap = driver.addCard(swapEvent, { id: 'swap', zone: 'hand', player });
  return { driver, sourceId, copyId, swap };
}

describe('source line moves through committed public gameplay', () => {
  it.each(['0', '1'] as const)(
    'counts an ordinary move and the source contribution to a swap for seat %s',
    async (player) => {
      const { driver, sourceId, copyId, swap } = setup(player);
      expect(driver.getPower(sourceId)).toBe(2500);
      await driver.moveBetweenLines(sourceId, 'frontLine', player);
      expect(driver.isInZone(sourceId, 'frontLine', player)).toBe(true);
      expect(driver.G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'movedToZone',
          cardId: sourceId,
          playerId: player,
          from: 'energyLine',
          to: 'frontLine',
        }),
      );
      expect(driver.getPower(sourceId)).toBe(3500);

      await driver.playCard(copyId, 'energyLine');
      expect(driver.getPower(sourceId)).toBe(3500);
      expect(driver.getPower(copyId)).toBe(2500);

      await driver.playCard(swap, 'frontLine');
      await driver.pickTarget(sourceId, player);
      await driver.pickTarget(copyId, player);
      expect(driver.getPower(sourceId)).toBe(3500);
      expect(driver.getPower(copyId)).toBe(2500);
      await driver.confirmAbilityTargets(player);

      expect(driver.isInZone(sourceId, 'energyLine', player)).toBe(true);
      expect(driver.isInZone(copyId, 'frontLine', player)).toBe(true);
      expect(driver.getPower(sourceId)).toBe(4500);
      expect(driver.getPower(copyId)).toBe(3500);

      await driver.advanceTurn(player);
      expect(driver.getPower(sourceId)).toBe(2500);
      expect(driver.getPower(copyId)).toBe(2500);
    },
  );

  it('draws on attack after the second move puts the character over 4000 BP', async () => {
    const { driver, sourceId, copyId, swap } = setup('0', 'frontLine');
    const nextSwap = driver.addCard(swapEvent, { id: 'second-swap', zone: 'hand' });
    const draw = driver.addCard(createTestCard(), { id: 'attack-draw', zone: 'deck' });

    await driver.playCard(copyId, 'energyLine');
    await driver.playCard(swap, 'frontLine');
    await driver.pickTarget(sourceId);
    await driver.pickTarget(copyId);
    await driver.confirmAbilityTargets();
    expect(driver.getPower(sourceId)).toBe(3500);
    expect(driver.isInZone(draw, 'deck', '0')).toBe(true);

    await driver.playCard(nextSwap, 'frontLine');
    await driver.pickTarget(copyId);
    await driver.pickTarget(sourceId);
    await driver.confirmAbilityTargets();
    expect(driver.getPower(sourceId)).toBe(4500);
    expect(driver.isInZone(draw, 'deck', '0')).toBe(true);
    await driver.resolveDirectAttack(sourceId, 0);
    expect(driver.isInZone(draw, 'hand', '0')).toBe(true);
  });

  it('does not draw on attack after just one move', async () => {
    const { driver, sourceId } = setup('0');
    const draw = driver.addCard(createTestCard(), { id: 'attack-draw', zone: 'deck' });
    await driver.moveBetweenLines(sourceId, 'frontLine');
    expect(driver.getPower(sourceId)).toBe(3500);
    await driver.resolveDirectAttack(sourceId, 0);
    expect(driver.isInZone(draw, 'deck', '0')).toBe(true);
  });

  it('excludes earlier moves after returning and playing the exact character again', async () => {
    const { driver, sourceId } = setup('0');
    const bounce = driver.addCard(
      createTestCard({
        type: 'event',
        abilities: [
          {
            id: 'return-one-character',
            timing: 'onPlayed',
            actions: [
              {
                type: 'moveToZone',
                target: 'choice',
                destinationZone: 'hand',
                restrictions: { zones: ['frontLine'], targetField: 'self', type: 'character' },
              },
            ],
          },
        ],
      }),
      { id: 'return-event', zone: 'hand' },
    );
    await driver.moveBetweenLines(sourceId, 'frontLine');
    expect(driver.getPower(sourceId)).toBe(3500);
    await driver.playCard(bounce, 'frontLine');
    await driver.pickTargets([sourceId]);
    expect(driver.isInZone(sourceId, 'hand', '0')).toBe(true);
    await driver.playCard(sourceId, 'energyLine');
    expect(driver.isInZone(sourceId, 'energyLine', '0')).toBe(true);
    expect(driver.getPower(sourceId)).toBe(2500);
  });
});

import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState, GameTestDriver } from '../test';
import { moveCard } from '../effectResolver/mutators/moveCard';
import { discardHandToLimit } from './ruleTransfers';
import { executeLineMovementBatch } from './movement';

function okabe(gameCardId: string) {
  return createTestCard({
    gameCardId,
    name: 'Okabe Rintaro',
    limitOverflowDestination: 'sidelined',
  });
}

describe('printed hand and line overflow destination', () => {
  it('redirects only the marked selection during mandatory public hand cleanup', async () => {
    const driver = new GameTestDriver().setLife('0', 5).setLife('1', 5).setTurn('0');
    driver.addCard(okabe('okabe'), { id: 'okabe', zone: 'hand' });
    driver.addCard(createTestCard(), { id: 'ordinary', zone: 'hand' });
    for (let i = driver.getSeed().playerField.hand.length; i < 10; i++) {
      driver.addCard(createTestCard(), { id: `hand-${i}`, zone: 'hand' });
    }
    expect((await driver.advanceTurn('0')).applied).toBe(true);
    expect(driver.resolution?.ability?.id).toBe('system-hand-limit-0');
    expect((await driver.pickTargets(['ordinary', 'okabe'], '0')).applied).toBe(true);
    expect(driver.field('0').hand).toHaveLength(8);
    expect(driver.isInZone('ordinary', 'removal', '0')).toBe(true);
    expect(driver.isInZone('okabe', 'sidelined', '0')).toBe(true);
  });

  it.each(['frontLine', 'energyLine'] as const)(
    'redirects a displaced %s Raid and splits its stack',
    async (zone) => {
      const driver = new GameTestDriver().setLife('0', 5).setLife('1', 5).setTurn('0');
      driver.addCard(okabe('okabe'), {
        id: 'okabe',
        zone,
        overrides: {
          isRaided: true,
          raidedCard: 'base',
          cardsUnder: [createTestCard({ gameCardId: 'base' })],
        },
      });
      for (let i = 1; i < 4; i++) driver.addCard(createTestCard(), { id: `ally-${i}`, zone });
      driver.addCard(createTestCard({ apCost: 0, requiredEnergy: 0 }), {
        id: 'incoming',
        zone: 'hand',
      });
      expect((await driver.playCard('incoming', zone)).applied).toBe(true);
      expect(driver.stage).toBe('pickFieldReplacement');
      expect((await driver.pickFieldReplacement('okabe')).applied).toBe(true);
      expect(driver.isInZone('incoming', zone, '0')).toBe(true);
      expect(driver.isInZone('okabe', 'sidelined', '0')).toBe(true);
      expect(driver.isInZone('base', 'sidelined', '0')).toBe(true);
      expect(driver.G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'movedToZone',
          cardId: 'okabe',
          from: zone,
          to: 'sidelined',
        }),
      );
    },
  );

  it('keeps a simultaneous move scoped to the controller and the displaced card', () => {
    const G = createTestGameState();
    G.playerTwoField.frontLine = [okabe('moving')];
    G.playerTwoField.energyLine = [
      okabe('leaving'),
      ...Array.from({ length: 3 }, (_, i) => createTestCard({ gameCardId: `ally-${i}` })),
    ];
    executeLineMovementBatch(
      G,
      { playerId: '1', cardIds: ['moving'], removals: ['leaving'] },
      { category: 'rule' },
    );
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual(['leaving']);
    expect(G.playerTwoField.energyLine.map((card) => card.gameCardId)).toContain('moving');
    expect(G.playerTwoField.energyLine).toHaveLength(4);
    expect(G.playerTwoField.frontLine).toEqual([]);
    expect(G.playerField.sidelined).toEqual([]);
  });

  it.each(['hand', 'frontLine', 'energyLine'] as const)(
    'preserves ordinary removal from %s',
    (zone) => {
      const G = createTestGameState();
      G.playerField[zone] = [okabe('ordinary-removal')];
      moveCard(G, 'ordinary-removal', 'removal', 'other', undefined, { category: 'ability' });
      expect(G.playerField.removal.map((card) => card.gameCardId)).toEqual(['ordinary-removal']);
      expect(G.playerField.sidelined).toEqual([]);
    },
  );

  it('applies the same destination during automatic hand cleanup', () => {
    const field = createTestGameState().playerField;
    field.hand = [okabe('kept'), okabe('excess')];
    discardHandToLimit(field, 1);
    expect(field.hand).toHaveLength(1);
    expect(field.hand[0].gameCardId).toBe('kept');
    expect(field.sidelined[0]?.gameCardId).toBe('excess');
  });
});

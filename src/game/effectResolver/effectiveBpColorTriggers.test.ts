import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../test';
import { createOnTriggerColorAbility } from '../abilities';

describe('color life triggers use opponent effective BP', () => {
  it.each(['red', 'blue'] as const)(
    'rejects a boosted opponent and resolves a legal %s target',
    async (color) => {
      const driver = new GameTestDriver(undefined, { playerId: '1' });
      driver.setTurn('1');
      driver.setLife('0', 2).setLife('1', 3);
      const attacker = driver.addCard(
        createTestCard({
          gameCardId: 'boosted-attacker',
          power: color === 'red' ? 2000 : 3000,
          abilities: [
            {
              id: 'own-turn-bp',
              timing: 'duringYourTurn',
              actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
            },
          ],
        }),
        { id: 'boosted-attacker', zone: 'frontLine', player: '1' },
      );
      const legal = driver.addCard(createTestCard({ power: color === 'red' ? 2500 : 3500 }), {
        id: 'legal-target',
        zone: 'frontLine',
        player: '1',
      });
      const source = driver.addCard(
        createTestCard({
          color,
          abilities: [createOnTriggerColorAbility('color-life', color)],
        }),
        { id: 'color-life', zone: 'life', player: '0' },
      );
      await driver.resolveDirectAttack(attacker, source, { attacker: '1', defender: '0' });
      await driver.waitForActivePlayerStage('0', 'pickAbilityTarget');
      expect(driver.getPower(attacker)).toBe(color === 'red' ? 3000 : 4000);
      expect(driver.getStoreState('0').G.activeResolution?.validTargets).toEqual([legal]);
      await expect(driver.pickTarget(attacker, '0')).rejects.toThrow();
      expect((await driver.pickTargets([legal], '0')).applied).toBe(true);
      expect(driver.isInZone(attacker, 'frontLine', '1')).toBe(true);
      expect(driver.isInZone(legal, color === 'red' ? 'sidelined' : 'hand', '1')).toBe(true);
    },
  );
});

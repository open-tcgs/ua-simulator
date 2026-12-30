import { describe, expect, it } from 'vitest';
import { GameTestDriver } from './test/gameTestDriver';

function runDefenderBattle(attackerPower: number) {
  const driver = new GameTestDriver();
  driver.setTurn('0').setLife('0', 3).setLife('1', 3);
  const defender = driver.addCard(
    {
      name: 'Gavv-like defender',
      power: 2000,
      restForDuration: 0,
      abilities: [
        {
          id: 'loser-energy-line',
          timing: 'duringOpponentsTurn',
          passive: true,
          conditions: [{ type: 'combatPairMatch', attacker: { bpMax: 3000 } }],
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'battleLossToEnergyLineSelf',
            },
          ],
        },
      ],
    },
    { id: 'defender', player: '1', zone: 'frontLine' },
  );
  const attacker = driver.addCard(
    { name: `${attackerPower} attacker`, power: attackerPower, restForDuration: 0 },
    { id: 'attacker', player: '0', zone: 'frontLine' },
  );

  return { driver, defender, attacker };
}

function runConflictBattle(
  defenderPlayer: '0' | '1',
  winnerEffectType: 'battleLossToRemoval' | 'battleLossToHand',
  attackerPower = 3000,
  defenderAbilitiesSuppressed = false,
) {
  const attackerPlayer = defenderPlayer === '0' ? '1' : '0';
  const driver = new GameTestDriver();
  driver.setTurn(attackerPlayer).setLife('0', 3).setLife('1', 3);
  const defender = driver.addCard(
    {
      name: 'Gavv-like defender',
      power: 2000,
      restForDuration: 0,
      abilitiesSuppressed: defenderAbilitiesSuppressed,
      abilities: [
        {
          id: 'loser-energy-line',
          timing: 'duringOpponentsTurn',
          passive: true,
          conditions: [{ type: 'combatPairMatch', attacker: { bpMax: 3000 } }],
          actions: [{ type: 'replacementEffect', effectType: 'battleLossToEnergyLineSelf' }],
        },
      ],
    },
    { id: 'defender', player: defenderPlayer, zone: 'frontLine' },
  );
  const attacker = driver.addCard(
    { name: 'winner with battle-loss replacement', power: attackerPower, restForDuration: 0 },
    { id: 'attacker', player: attackerPlayer, zone: 'frontLine' },
  );
  driver.getSeed().fieldEffects.push({
    type: 'replacementEffect',
    effectType: winnerEffectType,
    sourceCardId: attacker,
    playerId: attackerPlayer,
    duration: 'turn',
  });

  return { driver, defender, attacker, attackerPlayer };
}

describe('GAVV loser-owned battle-loss replacement (public path)', () => {
  it.each([3000])('moves the defender to energy at %s BP', async (attackerPower) => {
    const { driver, defender, attacker } = runDefenderBattle(attackerPower);

    await driver.attack(attacker, '0');
    await driver.targetLife(0);
    await driver.declareBlock(defender, '1');

    expect(driver.isInZone(defender, 'energyLine', '1')).toBe(true);
    expect(driver.isInZone(defender, 'sidelined', '1')).toBe(false);
    expect(driver.G.turnHistory.events.some((event) => event.type === 'sidelined')).toBe(false);
  });

  it('uses ordinary battle loss above the printed BP gate', async () => {
    const { driver, defender, attacker } = runDefenderBattle(3500);

    await driver.attack(attacker, '0');
    await driver.targetLife(0);
    await driver.declareBlock(defender, '1');

    expect(driver.isInZone(defender, 'sidelined', '1')).toBe(true);
    expect(driver.isInZone(defender, 'energyLine', '1')).toBe(false);
  });

  it.each(['battleLossToRemoval', 'battleLossToHand'] as const)(
    'prefers loser-owned energy over winner-owned %s through the public move path',
    async (winnerEffectType) => {
      const { driver, defender, attacker } = runConflictBattle('1', winnerEffectType);

      await driver.attack(attacker, '0');
      await driver.targetLife(0);
      await driver.declareBlock(defender, '1');

      expect(driver.isInZone(defender, 'energyLine', '1')).toBe(true);
      expect(driver.isInZone(defender, 'removal', '1')).toBe(false);
      expect(driver.isInZone(defender, 'hand', '1')).toBe(false);
      expect(
        driver.G.turnHistory.events.filter(
          (event) => event.type === 'movedToZone' && event.cardId === defender,
        ),
      ).toHaveLength(1);
      expect(
        driver.G.turnHistory.events.some(
          (event) => event.type === 'sidelined' && event.cardId === defender,
        ),
      ).toBe(false);
      expect(
        driver.G.turnHistory.events.some(
          (event) =>
            event.type === 'movedToZone' &&
            event.cardId === defender &&
            ['sidelined', 'removal', 'hand'].includes(event.to),
        ),
      ).toBe(false);
    },
  );

  it.each([
    [3500, false],
    [3000, true],
  ] as const)(
    'falls back to winner removal when loser self replacement is unavailable (%s, suppressed=%s)',
    async (attackerPower, suppressed) => {
      const { driver, defender, attacker } = runConflictBattle(
        '1',
        'battleLossToRemoval',
        attackerPower,
        suppressed,
      );

      await driver.attack(attacker, '0');
      await driver.targetLife(0);
      await driver.declareBlock(defender, '1');

      expect(driver.isInZone(defender, 'removal', '1')).toBe(true);
      expect(driver.isInZone(defender, 'energyLine', '1')).toBe(false);
      expect(driver.isInZone(defender, 'sidelined', '1')).toBe(false);
    },
  );

  it('completes loser-owned energy replacement after choosing a displaced energy card', async () => {
    const { driver, defender, attacker } = runConflictBattle('1', 'battleLossToRemoval');
    for (let index = 0; index < 4; index += 1) {
      driver.addCard(
        { name: `energy-${index}` },
        { id: `energy-${index}`, player: '1', zone: 'energyLine' },
      );
    }

    await driver.attack(attacker, '0');
    await driver.targetLife(0);
    await driver.declareBlock(defender, '1');
    expect(driver.G.pendingPlayCard?.targetZone).toBe('energyLine');

    await driver.pickFieldReplacement('energy-0', '1');

    expect(driver.isInZone(defender, 'energyLine', '1')).toBe(true);
    expect(driver.isInZone('energy-0', 'removal', '1')).toBe(true);
    expect(driver.G.stage).toBe('combat');
    expect(driver.G.combatState.phase).toBe('ATTACK_DECLARATION');
    expect(driver.G.pendingPlayCard).toBeUndefined();
    expect(
      driver.G.turnHistory.events.filter(
        (event) => event.type === 'battleResolved' && event.blockerId === defender,
      ),
    ).toHaveLength(1);
    expect(
      driver.G.turnHistory.events.some(
        (event) => event.type === 'sidelined' && event.cardId === defender,
      ),
    ).toBe(false);
  });

  it('applies the same provisional precedence when player 1 attacks player 0', async () => {
    const { driver, defender, attacker } = runConflictBattle('0', 'battleLossToRemoval');

    await driver.attack(attacker, '1');
    await driver.targetLife(1);
    await driver.declareBlock(defender, '0');

    expect(driver.isInZone(defender, 'energyLine', '0')).toBe(true);
    expect(driver.isInZone(defender, 'removal', '0')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../../test/factories';
import { resolveCombatResult } from './resolveCombatResult';

function setupBattle(overrides?: {
  attacker?: Parameters<typeof createTestCard>[0];
  blocker?: Parameters<typeof createTestCard>[0];
}) {
  const G = createTestGameState();
  const attacker = createTestCard({ gameCardId: 'attacker', power: 5000, ...overrides?.attacker });
  const blocker = createTestCard({ gameCardId: 'blocker', power: 4000, ...overrides?.blocker });

  G.playerId = '0';
  G.playerTwoId = '1';
  G.playerField.frontLine = [attacker];
  G.playerTwoField.frontLine = [blocker];

  return { G, attacker, blocker };
}

function resolveBattle(
  G: ReturnType<typeof createTestGameState>,
  attacker: ReturnType<typeof createTestCard>,
  blocker: ReturnType<typeof createTestCard>,
) {
  return resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);
}

describe('battleLossToRemoval', () => {
  it('moves the defeated character directly to Removal from an active field effect', () => {
    const { G, attacker, blocker } = setupBattle();
    G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToRemoval',
      sourceCardId: attacker.gameCardId,
      playerId: '0',
      duration: 'turn',
    });

    const result = resolveBattle(G, attacker, blocker);

    expect(result.battleResult).toBe('win');
    expect(G.playerTwoField.removal).toContain(blocker);
    expect(G.playerTwoField.sidelined).not.toContain(blocker);
    expect(G.playerTwoField.energyLine).not.toContain(blocker);
    expect(G.turnHistory.events.some((event) => event.type === 'sidelined')).toBe(false);
  });

  it('re-evaluates an active passive replacement for each battle', () => {
    const { G, attacker, blocker } = setupBattle({
      attacker: {
        abilities: [
          {
            id: 'battle-loss-removal',
            timing: 'duringYourTurn',
            passive: true,
            actions: [{ type: 'replacementEffect', effectType: 'battleLossToRemoval' }],
          },
        ],
      },
    });

    resolveBattle(G, attacker, blocker);

    expect(G.playerTwoField.removal).toContain(blocker);
    expect(G.playerTwoField.sidelined).not.toContain(blocker);
  });

  it.each(['battleLossToRemoval', 'battleLossToEnergyLine'] as const)(
    'does not apply %s when its action-level condition fails',
    (effectType) => {
      const { G, attacker, blocker } = setupBattle({
        attacker: {
          abilities: [
            {
              id: `conditional-${effectType}`,
              timing: 'duringYourTurn',
              passive: true,
              actions: [
                {
                  type: 'replacementEffect',
                  effectType,
                  conditions: [{ type: 'cardExists', targetCardName: 'Missing Card' }],
                },
              ],
            },
          ],
        },
      });

      resolveBattle(G, attacker, blocker);

      expect(G.playerTwoField.sidelined).toContain(blocker);
      expect(G.playerTwoField.removal).not.toContain(blocker);
      expect(G.playerTwoField.energyLine).not.toContain(blocker);
    },
  );

  it('keeps registered field effects active without re-evaluating their originating conditions', () => {
    const { G, attacker, blocker } = setupBattle({
      attacker: {
        abilities: [
          {
            id: 'inactive-origin',
            timing: 'duringYourTurn',
            passive: true,
            conditions: [{ type: 'cardExists', targetCardName: 'Missing Card' }],
            actions: [{ type: 'replacementEffect', effectType: 'battleLossToRemoval' }],
          },
        ],
      },
    });
    G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToRemoval',
      sourceCardId: attacker.gameCardId,
      playerId: '0',
      duration: 'turn',
    });

    resolveBattle(G, attacker, blocker);

    expect(G.playerTwoField.removal).toContain(blocker);
  });

  it('falls back to Sideline when the source is suppressed or does not win', () => {
    const suppressed = setupBattle({ attacker: { abilitiesSuppressed: true } });
    suppressed.G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToRemoval',
      sourceCardId: suppressed.attacker.gameCardId,
      playerId: '0',
      duration: 'turn',
    });

    resolveBattle(suppressed.G, suppressed.attacker, suppressed.blocker);
    expect(suppressed.G.playerTwoField.sidelined).toContain(suppressed.blocker);

    const loss = setupBattle({
      attacker: { power: 3000 },
      blocker: { power: 4000 },
    });
    loss.G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToRemoval',
      sourceCardId: loss.attacker.gameCardId,
      playerId: '0',
      duration: 'turn',
    });

    const result = resolveBattle(loss.G, loss.attacker, loss.blocker);
    expect(result.battleResult).toBe('loss');
    expect(loss.G.playerTwoField.removal).not.toContain(loss.blocker);
    expect(loss.G.playerTwoField.frontLine).toContain(loss.blocker);

    const wrongSource = setupBattle();
    wrongSource.G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToRemoval',
      sourceCardId: 'other-attacker',
      playerId: '0',
      duration: 'turn',
    });

    resolveBattle(wrongSource.G, wrongSource.attacker, wrongSource.blocker);
    expect(wrongSource.G.playerTwoField.sidelined).toContain(wrongSource.blocker);

    const inactivePassive = setupBattle({
      attacker: {
        abilities: [
          {
            id: 'during-opponent-turn',
            timing: 'duringOpponentsTurn',
            passive: true,
            actions: [{ type: 'replacementEffect', effectType: 'battleLossToRemoval' }],
          },
        ],
      },
    });

    resolveBattle(inactivePassive.G, inactivePassive.attacker, inactivePassive.blocker);
    expect(inactivePassive.G.playerTwoField.sidelined).toContain(inactivePassive.blocker);
  });

  it('uses field-effect order before passive ability order and action order', () => {
    const { G, attacker, blocker } = setupBattle({
      attacker: {
        abilities: [
          {
            id: 'first-passive',
            timing: 'duringYourTurn',
            passive: true,
            actions: [
              { type: 'replacementEffect', effectType: 'battleLossToRemoval' },
              { type: 'replacementEffect', effectType: 'battleLossToEnergyLine' },
            ],
          },
        ],
      },
    });
    G.fieldEffects.push(
      {
        type: 'replacementEffect',
        effectType: 'battleLossToEnergyLine',
        sourceCardId: attacker.gameCardId,
        playerId: '0',
        duration: 'turn',
      },
      {
        type: 'replacementEffect',
        effectType: 'battleLossToRemoval',
        sourceCardId: attacker.gameCardId,
        playerId: '0',
        duration: 'turn',
      },
    );

    resolveBattle(G, attacker, blocker);

    expect(G.playerTwoField.energyLine).toContain(blocker);
    expect(G.playerTwoField.removal).not.toContain(blocker);

    const passiveOnly = setupBattle({
      attacker: {
        abilities: [
          {
            id: 'first-passive',
            timing: 'duringYourTurn',
            passive: true,
            actions: [
              { type: 'replacementEffect', effectType: 'battleLossToRemoval' },
              { type: 'replacementEffect', effectType: 'battleLossToEnergyLine' },
            ],
          },
        ],
      },
    });

    resolveBattle(passiveOnly.G, passiveOnly.attacker, passiveOnly.blocker);
    expect(passiveOnly.G.playerTwoField.removal).toContain(passiveOnly.blocker);
  });

  it('does not apply immobile Energy-Line fallback to a Removal redirect', () => {
    const { G, attacker, blocker } = setupBattle({
      blocker: { tempKeywords: { immobile: { name: 'immobile', value: 1 } } },
    });
    G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToRemoval',
      sourceCardId: attacker.gameCardId,
      playerId: '0',
      duration: 'turn',
    });

    resolveBattle(G, attacker, blocker);

    expect(G.playerTwoField.removal).toContain(blocker);
  });
});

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

describe('battleLossToHand', () => {
  it('moves the defeated character directly to hand from an active field effect', () => {
    const { G, attacker, blocker } = setupBattle();
    G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToHand',
      sourceCardId: attacker.gameCardId,
      playerId: '0',
      duration: 'turn',
    });

    const result = resolveBattle(G, attacker, blocker);

    expect(result.battleResult).toBe('win');
    expect(G.playerTwoField.hand).toContain(blocker);
    expect(G.playerTwoField.sidelined).not.toContain(blocker);
    expect(G.playerTwoField.removal).not.toContain(blocker);
    expect(G.turnHistory.events.some((event) => event.type === 'sidelined')).toBe(false);
  });

  it('re-evaluates an active passive replacement for each battle', () => {
    const { G, attacker, blocker } = setupBattle({
      attacker: {
        abilities: [
          {
            id: 'battle-loss-hand',
            timing: 'duringYourTurn',
            passive: true,
            actions: [{ type: 'replacementEffect', effectType: 'battleLossToHand' }],
          },
        ],
      },
    });

    resolveBattle(G, attacker, blocker);

    expect(G.playerTwoField.hand).toContain(blocker);
    expect(G.playerTwoField.sidelined).not.toContain(blocker);
  });

  it('does not apply when its action-level condition fails', () => {
    const { G, attacker, blocker } = setupBattle({
      attacker: {
        abilities: [
          {
            id: 'conditional-battleLossToHand',
            timing: 'duringYourTurn',
            passive: true,
            actions: [
              {
                type: 'replacementEffect',
                effectType: 'battleLossToHand',
                conditions: [{ type: 'cardExists', targetCardName: 'Missing Card' }],
              },
            ],
          },
        ],
      },
    });

    resolveBattle(G, attacker, blocker);

    expect(G.playerTwoField.sidelined).toContain(blocker);
    expect(G.playerTwoField.hand).not.toContain(blocker);
  });

  it('falls back to Sideline when the source is suppressed or does not win', () => {
    const suppressed = setupBattle({ attacker: { abilitiesSuppressed: true } });
    suppressed.G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToHand',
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
      effectType: 'battleLossToHand',
      sourceCardId: loss.attacker.gameCardId,
      playerId: '0',
      duration: 'turn',
    });

    const result = resolveBattle(loss.G, loss.attacker, loss.blocker);
    expect(result.battleResult).toBe('loss');
    expect(loss.G.playerTwoField.hand).not.toContain(loss.blocker);
    expect(loss.G.playerTwoField.frontLine).toContain(loss.blocker);

    const wrongSource = setupBattle();
    wrongSource.G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToHand',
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
            actions: [{ type: 'replacementEffect', effectType: 'battleLossToHand' }],
          },
        ],
      },
    });

    resolveBattle(inactivePassive.G, inactivePassive.attacker, inactivePassive.blocker);
    expect(inactivePassive.G.playerTwoField.sidelined).toContain(inactivePassive.blocker);
  });
});

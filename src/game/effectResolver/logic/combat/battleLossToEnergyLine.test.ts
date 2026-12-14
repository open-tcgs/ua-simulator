import { describe, it, expect } from 'vitest';
import { resolveCombatResult } from './resolveCombatResult';
import { handleBattleResolution } from './stateHandlers/handleBattleResolution';
import { replaceFieldCard } from '../abilityMoves/placementOrchestration';
import { createTestCard, createTestGameState } from '../../../test/factories';

describe('battleLossToEnergyLine Integration', () => {
  function setupLoserSelfReplacement(attackerPower: number, suppressed = false) {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', power: attackerPower });
    const blocker = createTestCard({
      gameCardId: 'blocker',
      // The defender must lose for the loser-owned replacement to be eligible.
      power: 2000,
      abilitiesSuppressed: suppressed,
      abilities: [
        {
          id: 'loser-energy-line',
          timing: 'duringOpponentsTurn',
          passive: true,
          conditions: [
            {
              type: 'combatPairMatch',
              attacker: { bpMax: 3000 },
            },
          ],
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'battleLossToEnergyLineSelf',
            },
          ],
        },
      ],
    });

    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.playerId = '0';
    G.playerTwoId = '1';
    G.combatState.attackerId = '0';
    return { G, attacker, blocker };
  }

  it.each([2999, 3000])('moves a losing defender to energy at attacker BP %s', (attackerPower) => {
    const { G, attacker, blocker } = setupLoserSelfReplacement(attackerPower);

    const result = resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

    expect(result.battleResult).toBe('win');
    expect(G.playerTwoField.energyLine).toContain(blocker);
    expect(G.playerTwoField.sidelined).not.toContain(blocker);
    expect(G.turnHistory.events.some((event) => event.type === 'sidelined')).toBe(false);
  });

  it('falls back to ordinary sideline above the printed BP gate', () => {
    const { G, attacker, blocker } = setupLoserSelfReplacement(3500);

    resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

    expect(G.playerTwoField.sidelined).toContain(blocker);
    expect(G.playerTwoField.energyLine).not.toContain(blocker);
  });

  it('does not apply a suppressed loser-owned replacement', () => {
    const { G, attacker, blocker } = setupLoserSelfReplacement(3000, true);

    resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

    expect(G.playerTwoField.sidelined).toContain(blocker);
    expect(G.playerTwoField.energyLine).not.toContain(blocker);
  });

  it('keeps the normal energy-line capacity continuation for the loser-owned replacement', () => {
    const { G, attacker, blocker } = setupLoserSelfReplacement(3000);
    G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToRemoval',
      sourceCardId: attacker.gameCardId,
      playerId: '0',
      duration: 'turn',
    });
    G.playerTwoField.energyLine = Array(4)
      .fill(null)
      .map((_, index) => createTestCard({ gameCardId: `energy-${index}` }));

    const result = resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

    expect(result.status).toBe('WAITING_FOR_INPUT');
    expect(result.stage).toBe('pickFieldReplacement');
    expect(G.pendingPlayCard?.cardId).toBe(blocker.gameCardId);
    expect(G.pendingPlayCard?.targetZone).toBe('energyLine');
  });

  it.each(['battleLossToRemoval', 'battleLossToHand'] as const)(
    'prefers loser-owned energy replacement over winner-owned %s',
    (winnerEffectType) => {
      const { G, attacker, blocker } = setupLoserSelfReplacement(3000);
      G.fieldEffects.push({
        type: 'replacementEffect',
        effectType: winnerEffectType,
        sourceCardId: attacker.gameCardId,
        playerId: '0',
        duration: 'turn',
      });

      resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

      expect(G.playerTwoField.energyLine).toContain(blocker);
      expect(G.playerTwoField.removal).not.toContain(blocker);
      expect(G.playerTwoField.hand).not.toContain(blocker);
    },
  );

  it('prefers loser-owned energy replacement over a winner passive replacement', () => {
    const { G, attacker, blocker } = setupLoserSelfReplacement(3000);
    attacker.abilities = [
      {
        id: 'winner-removal',
        timing: 'duringYourTurn',
        passive: true,
        actions: [{ type: 'replacementEffect', effectType: 'battleLossToRemoval' }],
      },
    ];

    resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

    expect(G.playerTwoField.energyLine).toContain(blocker);
    expect(G.playerTwoField.removal).not.toContain(blocker);
  });

  it('falls back to the winner destination when the loser replacement BP gate fails', () => {
    const { G, attacker, blocker } = setupLoserSelfReplacement(3500);
    G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToRemoval',
      sourceCardId: attacker.gameCardId,
      playerId: '0',
      duration: 'turn',
    });

    resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

    expect(G.playerTwoField.removal).toContain(blocker);
    expect(G.playerTwoField.sidelined).not.toContain(blocker);
  });

  it('falls back to the winner destination when the loser replacement is suppressed', () => {
    const { G, attacker, blocker } = setupLoserSelfReplacement(3000, true);
    G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToHand',
      sourceCardId: attacker.gameCardId,
      playerId: '0',
      duration: 'turn',
    });

    resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

    expect(G.playerTwoField.hand).toContain(blocker);
    expect(G.playerTwoField.sidelined).not.toContain(blocker);
  });

  it.each(['battleLossToRemoval', 'battleLossToHand'] as const)(
    'falls back to winner-owned %s when the loser cannot move lines',
    (winnerEffectType) => {
      const { G, attacker, blocker } = setupLoserSelfReplacement(3000);
      blocker.tempKeywords = { immobile: { name: 'immobile', value: 1 } };
      G.fieldEffects.push({
        type: 'replacementEffect',
        effectType: winnerEffectType,
        sourceCardId: attacker.gameCardId,
        playerId: '0',
        duration: 'turn',
      });

      resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

      if (winnerEffectType === 'battleLossToRemoval') {
        expect(G.playerTwoField.removal).toContain(blocker);
      } else {
        expect(G.playerTwoField.hand).toContain(blocker);
      }
      expect(G.playerTwoField.sidelined).not.toContain(blocker);
    },
  );

  it('Happy Path: Attacker has effect, blocker moves to energy line', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', power: 5000 });
    const blocker = createTestCard({ gameCardId: 'blocker', power: 4000 });

    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.playerId = '0';
    G.playerTwoId = '1';

    // Register effect
    G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToEnergyLine',
      sourceCardId: 'attacker',
      playerId: '0',
      duration: 'turn',
    });

    const result = resolveCombatResult(G, attacker, blocker, G.playerTwoField, '0', ['0', '1']);

    expect(result.battleResult).toBe('win');
    expect(G.playerTwoField.frontLine).not.toContain(blocker);
    expect(G.playerTwoField.energyLine).toContain(blocker);
    expect(G.playerTwoField.sidelined).not.toContain(blocker);
  });

  it('Overflow Path: Energy line full -> trigger pickFieldReplacement', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', power: 5000 });
    const blocker = createTestCard({ gameCardId: 'blocker', power: 4000 });

    // Fill opponent's energy line
    G.playerTwoField.energyLine = Array(4)
      .fill(null)
      .map((_, i) => createTestCard({ gameCardId: `e${i}` }));
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];

    G.playerId = '0';
    G.playerTwoId = '1';
    G.combatState = {
      attackerId: '0',
      attackerIndex: 0,
      blockerIndex: 0,
      targetedLife: [],
      lifeToTarget: 0,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      phase: 'BATTLE_RESOLUTION',
      attackerZone: 'frontLine',
    };

    // Register effect
    G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToEnergyLine',
      sourceCardId: 'attacker',
      playerId: '0',
      duration: 'turn',
    });

    const res = handleBattleResolution(G, '0');

    if (!res) {
      expect.fail('handleBattleResolution returned undefined');
    }
    expect(res.status).toBe('WAITING_FOR_INPUT');
    expect(res.stage).toBe('pickFieldReplacement');
    expect(res.playerId).toBe('1'); // Defender is P1

    expect(G.pendingPlayCard).toBeDefined();
    expect(G.pendingPlayCard?.cardId).toBe('blocker');
    expect(G.pendingPlayCard?.targetZone).toBe('energyLine');
    expect(G.pendingPlayCard?.fromZone).toBe('frontLine');

    // Simulate player picking 'e0' for replacement
    replaceFieldCard(G, 'e0', G.pendingPlayCard?.resolutionDecision);

    expect(G.playerTwoField.energyLine).toContain(blocker);
    expect(G.playerTwoField.energyLine.find((c) => c.gameCardId === 'e0')).toBeUndefined();
    expect(G.playerTwoField.removal.find((c) => c.gameCardId === 'e0')).toBeDefined();
    expect(G.playerTwoField.frontLine).not.toContain(blocker);
  });

  it('Scope Check: Effect only applies to specific source card', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', power: 5000 });
    const blocker = createTestCard({ gameCardId: 'blocker', power: 4000 });

    G.playerTwoField.frontLine = [blocker];

    // Effect registered for DIFFERENT card
    G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToEnergyLine',
      sourceCardId: 'other-card',
      playerId: '0',
      duration: 'turn',
    });

    resolveCombatResult(G, attacker, blocker, G.playerTwoField, '1', ['0', '1']);

    expect(G.playerTwoField.energyLine).not.toContain(blocker);
    expect(G.playerTwoField.sidelined).toContain(blocker); // normal sideline
  });

  it('Symmetry Check: Player 2 (Opponent) has effect, Player 1 blocker moves to energy line', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker-p2', power: 5000 });
    const blocker = createTestCard({ gameCardId: 'blocker-p1', power: 4000 });

    G.playerTwoField.frontLine = [attacker];
    G.playerField.frontLine = [blocker];
    G.playerId = '0';
    G.playerTwoId = '1';

    // Register effect for Player 2
    G.fieldEffects.push({
      type: 'replacementEffect',
      effectType: 'battleLossToEnergyLine',
      sourceCardId: 'attacker-p2',
      playerId: '1',
      duration: 'turn',
    });

    // resolveCombatResult: Defender is Player 1 (G.playerField)
    const result = resolveCombatResult(G, attacker, blocker, G.playerField, '0', ['0', '1']);

    expect(result.battleResult).toBe('win');
    expect(G.playerField.frontLine).not.toContain(blocker);
    expect(G.playerField.energyLine).toContain(blocker);
    expect(G.playerField.sidelined).not.toContain(blocker);
  });
});

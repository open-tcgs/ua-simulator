import { describe, expect, it } from 'vitest';
import {
  createTestCard,
  createTestCombatState,
  createTestField,
  createTestGameState,
  GameTestDriver,
} from '../../../test';
import { replaceFieldCard } from './placementOrchestration';

function pendingReplacement(cardId: string) {
  return {
    cardId,
    playerId: '0',
    resting: false,
    fromZone: 'hand' as const,
    targetZone: 'frontLine' as const,
    resolutionDecision: { decisionId: 'replacement', revision: 0 },
    ignoreAp: true,
    ignoreEnergy: true,
  };
}

describe('field replacement combat bookkeeping', () => {
  it('ends a combat whose attacker is replaced without rebinding the replacement', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const replacement = createTestCard({ gameCardId: 'replacement' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [attacker], hand: [replacement] }),
      combatState: createTestCombatState({
        attackerId: '0',
        attackerCardId: attacker.gameCardId,
        attackerIndex: 0,
        attackerZone: 'frontLine',
        phase: 'BLOCK_DECLARATION',
      }),
      pendingPlayCard: pendingReplacement(replacement.gameCardId),
    });

    const result = replaceFieldCard(G, attacker.gameCardId, G.pendingPlayCard?.resolutionDecision);

    expect(result).toMatchObject({ status: 'COMPLETE' });
    expect(G.combatState).toMatchObject({
      attackerId: '0',
      attackerCardId: attacker.gameCardId,
      attackerZone: undefined,
      attackerIndex: null,
      phase: 'COMBAT_END',
    });
    expect(G.playerField.frontLine).toContainEqual(
      expect.objectContaining({ gameCardId: replacement.gameCardId }),
    );
    expect(G.combatState.attackerCardId).not.toBe(replacement.gameCardId);
  });

  it('clears a replaced blocker and reindexes independent combat roles', () => {
    const blocker = createTestCard({ gameCardId: 'blocker' });
    const beforeAttacker = createTestCard({ gameCardId: 'before-attacker' });
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const replacement = createTestCard({ gameCardId: 'replacement' });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [blocker],
        hand: [replacement],
      }),
      playerTwoField: createTestField({ frontLine: [beforeAttacker, attacker] }),
      combatState: createTestCombatState({
        attackerId: '1',
        attackerCardId: attacker.gameCardId,
        attackerIndex: 1,
        attackerZone: 'frontLine',
        targetedPlayer: '0',
        blockerIndex: 0,
        blockerCardId: blocker.gameCardId,
        phase: 'BLOCK_DECLARATION',
      }),
      pendingPlayCard: pendingReplacement(replacement.gameCardId),
    });

    const result = replaceFieldCard(G, blocker.gameCardId, G.pendingPlayCard?.resolutionDecision);

    expect(result).toMatchObject({ status: 'COMPLETE' });
    expect(G.combatState).toMatchObject({
      attackerIndex: 1,
      blockerIndex: null,
      phase: 'BLOCK_DECLARATION',
    });
    expect(G.combatState.attackerCardId).toBe(attacker.gameCardId);
  });

  it('reindexes an attacker when an unrelated card before it is replaced', () => {
    const removed = createTestCard({ gameCardId: 'removed' });
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const replacement = createTestCard({ gameCardId: 'replacement' });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [removed, attacker],
        hand: [replacement],
      }),
      combatState: createTestCombatState({
        attackerId: '0',
        attackerCardId: attacker.gameCardId,
        attackerIndex: 1,
        attackerZone: 'frontLine',
        phase: 'BLOCK_DECLARATION',
      }),
      pendingPlayCard: pendingReplacement(replacement.gameCardId),
    });

    replaceFieldCard(G, removed.gameCardId, G.pendingPlayCard?.resolutionDecision);

    expect(G.combatState).toMatchObject({
      attackerIndex: 0,
      attackerCardId: attacker.gameCardId,
      phase: 'BLOCK_DECLARATION',
    });
  });

  it('does not infer a removed role from an index when its card identity is authoritative', () => {
    const wrongCard = createTestCard({ gameCardId: 'wrong-card' });
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const replacement = createTestCard({ gameCardId: 'replacement' });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [wrongCard],
        hand: [replacement],
      }),
      combatState: createTestCombatState({
        attackerId: '0',
        attackerCardId: attacker.gameCardId,
        attackerIndex: 0,
        attackerZone: 'frontLine',
        phase: 'BLOCK_DECLARATION',
      }),
      pendingPlayCard: pendingReplacement(replacement.gameCardId),
    });

    replaceFieldCard(G, wrongCard.gameCardId, G.pendingPlayCard?.resolutionDecision);

    expect(G.combatState).toMatchObject({
      attackerIndex: 0,
      attackerCardId: attacker.gameCardId,
      phase: 'BLOCK_DECLARATION',
    });
  });

  it('clears and reindexes the snipe target independently of the blocker', () => {
    const removed = createTestCard({ gameCardId: 'removed' });
    const snipeTarget = createTestCard({ gameCardId: 'snipe-target' });
    const replacement = createTestCard({ gameCardId: 'replacement' });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [removed, snipeTarget],
        hand: [replacement],
      }),
      combatState: createTestCombatState({
        attackerId: '1',
        targetedPlayer: '0',
        blockerIndex: null,
        snipeTargetIndex: 1,
        snipeTargetCardId: snipeTarget.gameCardId,
        phase: 'LIFE_TARGETING',
      }),
      pendingPlayCard: pendingReplacement(replacement.gameCardId),
    });

    replaceFieldCard(G, removed.gameCardId, G.pendingPlayCard?.resolutionDecision);

    expect(G.combatState.snipeTargetIndex).toBe(0);
    expect(G.combatState.snipeTargetCardId).toBe(snipeTarget.gameCardId);
  });

  it('uses the legacy index fallback when a combat role has no card identity', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const replacement = createTestCard({ gameCardId: 'replacement' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [attacker], hand: [replacement] }),
      combatState: createTestCombatState({
        attackerId: '0',
        attackerCardId: undefined,
        attackerIndex: 0,
        attackerZone: 'frontLine',
        phase: 'BLOCK_DECLARATION',
      }),
      pendingPlayCard: pendingReplacement(replacement.gameCardId),
    });

    replaceFieldCard(G, attacker.gameCardId, G.pendingPlayCard?.resolutionDecision);

    expect(G.combatState).toMatchObject({
      attackerIndex: null,
      attackerZone: undefined,
      phase: 'COMBAT_END',
    });
  });

  it('applies replacement through the public GameTestDriver move path', async () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const replacement = createTestCard({ gameCardId: 'replacement' });
    const filler = Array.from({ length: 3 }, (_, index) =>
      createTestCard({ gameCardId: `filler-${index}` }),
    );
    const driver = new GameTestDriver(undefined, {
      stage: 'pickFieldReplacement',
      playerField: createTestField({
        frontLine: [attacker, ...filler],
        hand: [replacement],
        life: Array.from({ length: 7 }, (_, index) =>
          createTestCard({ gameCardId: `p0-life-${index}` }),
        ),
      }),
      playerTwoField: createTestField({
        life: Array.from({ length: 7 }, (_, index) =>
          createTestCard({ gameCardId: `p1-life-${index}` }),
        ),
      }),
      combatState: createTestCombatState({
        attackerId: '0',
        attackerCardId: attacker.gameCardId,
        attackerIndex: 0,
        attackerZone: 'frontLine',
        phase: 'BLOCK_DECLARATION',
      }),
      pendingPlayCard: pendingReplacement(replacement.gameCardId),
    });

    const result = await driver.pickFieldReplacement(attacker.gameCardId);

    expect(result.applied).toBe(true);
    expect(driver.G.combatState.phase).toBe('ATTACK_DECLARATION');
    expect(driver.G.combatState.attackerCardId).toBeUndefined();
    expect(driver.G.playerField.frontLine).toContainEqual(
      expect.objectContaining({ gameCardId: replacement.gameCardId }),
    );
  });
});

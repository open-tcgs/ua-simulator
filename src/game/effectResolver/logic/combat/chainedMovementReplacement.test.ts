import { describe, expect, it } from 'vitest';
import {
  createTestAbility,
  createTestCard,
  createTestCombatState,
  createTestField,
  createTestGameState,
} from '../../../test/factories';
import { acceptMoveReplacement, declineMoveReplacement } from '../abilityMoves/moveReplacement';
import { resolveCombatState } from './resolveCombatState';
import { orchestration } from '../../../moves/triggerOrdering';
import { moves as combatMoves } from '../../../moves/combat';

function createBattleWithReplacementProviders() {
  const attacker = createTestCard({
    gameCardId: 'attacker',
    power: 4000,
    restForDuration: 1,
    keywords: {
      doubleAttack: { name: 'doubleAttack', value: 1 },
      impact: { name: 'impact', value: 1 },
    },
    abilities: [
      createTestAbility({
        id: 'draw-on-win',
        timing: 'onAttackWin',
        actions: [{ type: 'draw', count: 1 }],
      }),
    ],
  });
  const blocker = createTestCard({
    gameCardId: 'blocker',
    name: 'Blocker',
    power: 1000,
    restForDuration: 0,
  });
  const providers = ['first-provider', 'second-provider'].map((gameCardId) =>
    createTestCard({
      gameCardId,
      abilities: [
        createTestAbility({
          id: `${gameCardId}-replacement`,
          timing: 'continuous',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'sidelineSourceInstead',
              departureDestinations: ['sidelined'],
              excludeDepartureKinds: ['bpReductionToZero'],
              protectedRestrictions: { targetField: 'self', name: blocker.name },
              optional: true,
            },
          ],
        }),
      ],
    }),
  );
  const G = createTestGameState({
    playerField: createTestField({
      frontLine: [attacker],
      deck: ['extra-draw', 'win-draw'].map((gameCardId) => createTestCard({ gameCardId })),
    }),
    playerTwoField: createTestField({
      frontLine: [blocker, ...providers],
      life: [
        createTestCard({ gameCardId: 'impact-life' }),
        createTestCard({ gameCardId: 'remaining-life' }),
      ],
    }),
    combatState: createTestCombatState({
      phase: 'BATTLE_RESOLUTION',
      attackerCardId: attacker.gameCardId,
      blockerCardId: blocker.gameCardId,
      blockerIndex: 0,
    }),
  });
  G.turnHistory.attackCount[attacker.gameCardId] = 1;
  return G;
}

describe('chained battle movement replacements', () => {
  it.each(['accept', 'decline'] as const)('resumes the saved battle win once (%s)', (decision) => {
    const G = createBattleWithReplacementProviders();
    const context = { playerId: '0' };
    const waiting = { status: 'WAITING_FOR_INPUT', stage: 'pickMoveReplacement', playerId: '1' };
    expect(resolveCombatState(G, context)).toEqual(waiting);
    const firstOffer = G.activeResolution!.pendingMoveReplacement!;
    const firstToken = G.activeResolution!.resolutionDecision;
    expect(firstOffer.replacement.sourceCardId).toBe('first-provider');
    expect(firstOffer.resume).toEqual({
      kind: 'combatBattle',
      attackerId: 'attacker',
      blockerId: 'blocker',
      battleResult: 'win',
      playerId: '0',
    });
    expect(G.turnHistory.events.filter((event) => event.type === 'battleResolved')).toEqual([]);
    expect(G.playerField.frontLine[0].restForDuration).toBe(1);
    expect(G.turnHistory.blockCount.blocker).toBe(1);

    expect(declineMoveReplacement(G, '1', firstToken)).toEqual(waiting);
    // Fresh discovery can reconstruct equal values. The already-resolved battle
    // should still provide the authoritative resume object before persistence.
    expect(G.activeResolution!.pendingMoveReplacement!.resume).toBe(firstOffer.resume);
    const restored: typeof G = JSON.parse(JSON.stringify(G));
    const secondToken = restored.activeResolution!.resolutionDecision;
    expect(secondToken).not.toEqual(firstToken);
    expect(restored.activeResolution!.pendingMoveReplacement).toMatchObject({
      replacement: { sourceCardId: 'second-provider', playerId: '1' },
      bypassReplacementSourceIds: ['first-provider'],
      resume: firstOffer.resume,
    });
    const waitingState = JSON.stringify(restored);
    expect(declineMoveReplacement(restored, '1', firstToken)).toBe('INVALID_MOVE');
    expect(JSON.stringify(restored)).toBe(waitingState);

    const settled =
      decision === 'accept'
        ? acceptMoveReplacement(restored, '1', 'second-provider', secondToken)
        : declineMoveReplacement(restored, '1', secondToken);
    expect(settled).toEqual({ status: 'COMPLETE', playerId: '0' });
    expect(restored.combatState).toMatchObject({
      phase: 'RESOLVING_ATTACK_WIN_TRIGGERS',
      attackerId: '0',
      targetedPlayer: '1',
      attackerCardId: 'attacker',
      blockerCardId: 'blocker',
      battleResult: 'win',
      impactAtBattleWin: 1,
    });
    expect(restored.playerField.frontLine[0].restForDuration).toBe(0);
    expect(restored.activeResolution).toBeUndefined();
    const settledState = JSON.stringify(restored);
    expect(acceptMoveReplacement(restored, '1', 'second-provider', secondToken)).toBe(
      'INVALID_MOVE',
    );
    expect(JSON.stringify(restored)).toBe(settledState);

    expect(resolveCombatState(restored, context)).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'orderTriggers',
      playerId: '0',
    });
    const triggerIds = restored.triggerBuffer.map(({ ability }) => ability.id);
    const draw = triggerIds.indexOf('draw-on-win');
    const impact = triggerIds.indexOf('combat-impact-order-entry');
    expect(triggerIds).toHaveLength(2);
    expect(draw).toBeGreaterThanOrEqual(0);
    expect(impact).toBeGreaterThanOrEqual(0);
    expect(
      orchestration.chooseTriggerOrder(restored, '0', {
        order: decision === 'accept' ? [impact, draw] : [draw, impact],
      }),
    ).toEqual({});
    expect(resolveCombatState(restored, context)).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'combat',
      playerId: '0',
    });
    expect(combatMoves.targetLife(restored, 0, '0')).toEqual({
      status: 'COMPLETE',
      playerId: '0',
    });
    expect(restored.combatState.phase).toBe('ATTACK_DECLARATION');
    expect(restored.turnHistory.events.filter((event) => event.type === 'battleResolved')).toEqual([
      {
        type: 'battleResolved',
        result: 'win',
        attackerId: 'attacker',
        blockerId: 'blocker',
        playerId: '0',
        power: { attacker: 4000, defender: 1000 },
      },
    ]);
    expect(restored.turnHistory.attackCount.attacker).toBe(1);
    expect(restored.turnHistory.blockCount.blocker).toBe(1);
    expect(restored.playerField.frontLine[0].restForDuration).toBe(0);
    expect(restored.playerField.hand.map((card) => card.gameCardId)).toEqual(['win-draw']);
    expect(restored.playerField.deck.map((card) => card.gameCardId)).toEqual(['extra-draw']);
    expect(restored.playerTwoField.life.map((card) => card.gameCardId)).toEqual(['remaining-life']);
    expect(restored.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual([
      decision === 'accept' ? 'second-provider' : 'blocker',
      'impact-life',
    ]);
    expect(restored.playerTwoField.frontLine.map((card) => card.gameCardId)).toEqual(
      decision === 'accept' ? ['blocker', 'first-provider'] : ['first-provider', 'second-provider'],
    );
    expect(restored.resolution).toEqual([]);
    expect(restored.pendingAbilities).toEqual([]);
    expect(restored.triggerBuffer).toEqual([]);
    expect(restored.pendingPlayCard).toBeUndefined();
    expect(restored.activeResolution).toBeUndefined();
  });
});

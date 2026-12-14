import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sharedMoves } from './sharedMoves';
import { createTestCard, createTestGameState } from '../test/factories';
import { createTestCtx, createTestEvents, TestMoveFn, createTestCombatState } from '../test/factories';
import { AbilityTiming, GameState, Ctx, Events } from '../../types';

vi.mock('../effectResolver', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../effectResolver')>();
  vi.spyOn(actual.EffectResolver, 'triggerAbilities').mockReturnValue(false);
  vi.spyOn(actual.EffectResolver, 'canActivateAbility').mockReturnValue(true);
  return {
    ...actual,
    commitTriggers: vi.fn(),
    resolvePendingAbilityQueue: vi.fn().mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    }),
  };
});

import { EffectResolver, resolvePendingAbilityQueue } from '../effectResolver';
import { handleResolutionResult } from './ability.utils';

const triggerAbilities = vi.mocked(EffectResolver.triggerAbilities);

describe('sharedMoves', () => {
  describe('forceEndTurn', () => {
    it.each(['main', 'combat'] as const)(
      'rejects forceEndTurn in %s while an able mandatory attacker is available',
      (stage) => {
        const gameState = createTestGameState({ stage });
        const ctx = createTestCtx({ currentPlayer: '0' });
        const events = createTestEvents();
        const attacker = createTestCard({
          gameCardId: 'must-attack-force-end',
          restForDuration: 0,
          keywords: {
            mustAttackIfAble: { name: 'mustAttackIfAble', value: 1 },
          },
        });
        gameState.playerField.frontLine = [attacker];

        const result = (sharedMoves.forceEndTurn as TestMoveFn)({ G: gameState, ctx, events }, '0');

        expect(result).toBe('INVALID_MOVE');
        expect(triggerAbilities).not.toHaveBeenCalled();
        expect(events.endTurn).not.toHaveBeenCalled();
      },
    );
  });

  describe('activateEndOfCombatAbility', () => {
    let gameState: GameState;
    let ctx: Ctx;
    let events: Events;
    let move: TestMoveFn;

    beforeEach(() => {
      gameState = createTestGameState();
      ctx = createTestCtx({ currentPlayer: '0' });
      events = createTestEvents();
      move = sharedMoves.activateEndOfCombatAbility as TestMoveFn;
      vi.clearAllMocks();
    });

    it('returns INVALID_MOVE if it is not the players turn', () => {
      const result = move({ G: gameState, ctx, events }, 'test-card', '1', 'test-ability');
      expect(result).toBe('INVALID_MOVE');
    });

    it('returns INVALID_MOVE if the card does not exist', () => {
      const result = move({ G: gameState, ctx, events }, 'missing-card', '0', 'test-ability');
      expect(result).toBe('INVALID_MOVE');
    });

    it('returns INVALID_MOVE if the ability is not an end-of-combat timing', () => {
      const card = {
        ...gameState.playerField.deck[0],
        gameCardId: 'test-card',
        abilities: [{ id: 'test-ability', timing: 'activateMain' as AbilityTiming, actions: [] }],
      };
      gameState.playerField.frontLine = [card];

      const result = move({ G: gameState, ctx, events }, 'test-card', '0', 'test-ability');
      expect(result).toBe('INVALID_MOVE');
    });

    it('returns INVALID_MOVE if EffectResolver.canActivateAbility returns false', () => {
      const card = {
        ...gameState.playerField.deck[0],
        gameCardId: 'test-card',
        abilities: [
          { id: 'test-ability', timing: 'onCombatPhaseEnd' as AbilityTiming, actions: [] },
        ],
      };
      gameState.playerField.frontLine = [card];
      (
        EffectResolver.canActivateAbility as unknown as ReturnType<typeof vi.fn>
      ).mockReturnValueOnce(false);

      const result = move({ G: gameState, ctx, events }, 'test-card', '0', 'test-ability');
      expect(result).toBe('INVALID_MOVE');
    });

    it.each(['main', 'combat'] as const)(
      'cannot skip mandatory attacks through an end-of-combat ability from %s',
      (stage) => {
        gameState.stage = stage;
        gameState.playerField.frontLine = [
          createTestCard({
            gameCardId: 'end-combat-source',
            abilities: [{ id: 'end-combat-ability', timing: 'onCombatPhaseEnd', actions: [] }],
          }),
          createTestCard({
            gameCardId: 'mandatory-attacker',
            restForDuration: 0,
            keywords: { mustAttackIfAble: { name: 'mustAttackIfAble', value: 1 } },
          }),
        ];
        const before = structuredClone(gameState);

        const result = move(
          { G: gameState, ctx, events },
          'end-combat-source',
          '0',
          'end-combat-ability',
        );

        expect(result).toBe('INVALID_MOVE');
        expect(gameState).toEqual(before);
        expect(triggerAbilities).not.toHaveBeenCalled();
        expect(events.endTurn).not.toHaveBeenCalled();
      },
    );

    it('dispatches triggers and performs end turn', () => {
      const card = {
        ...gameState.playerField.deck[0],
        gameCardId: 'test-card',
        abilities: [
          { id: 'test-ability', timing: 'onCombatPhaseEnd' as AbilityTiming, actions: [] },
        ],
      };
      gameState.playerField.frontLine = [card];
      gameState.stage = 'combat';

      // We must check if combatState is initialized and set it, using type GameState
      gameState.combatState = createTestCombatState({ attackerId: '0' });

      move({ G: gameState, ctx, events }, 'test-card', '0', 'test-ability');

      expect(triggerAbilities).toHaveBeenNthCalledWith(
        1,
        gameState,
        'onCombatPhaseEnd',
        { playerId: '0' },
        [],
        true,
      );
      expect(triggerAbilities).toHaveBeenNthCalledWith(2, gameState, 'onEndTurnPhaseStart', {
        playerId: '0',
      });
      expect(triggerAbilities).toHaveBeenNthCalledWith(3, gameState, 'onTurnEnd', {
        playerId: '0',
      });

      // Combat state wiped
      expect(gameState.combatState.attackerId).toBeNull();

      expect(events.endTurn).toHaveBeenCalled();
      expect(gameState.postResolutionAction).toBeUndefined();
    });

    it('dispatches the selected onAttackEnd ability and the normal phase-end window', () => {
      const card = {
        ...gameState.playerField.deck[0],
        gameCardId: 'test-card',
        abilities: [{ id: 'test-ability', timing: 'onAttackEnd' as AbilityTiming, actions: [] }],
      };
      gameState.playerField.frontLine = [card];
      gameState.stage = 'combat';
      gameState.combatState = createTestCombatState({ attackerId: '0' });

      move({ G: gameState, ctx, events }, 'test-card', '0', 'test-ability');

      expect(triggerAbilities).toHaveBeenNthCalledWith(
        1,
        gameState,
        'onAttackEnd',
        {
          playerId: '0',
          turnPlayerId: '0',
          sourceCardId: 'test-card',
          specificAbilityId: 'test-ability',
        },
        [],
        true,
      );
      expect(triggerAbilities).toHaveBeenNthCalledWith(
        2,
        gameState,
        'onCombatPhaseEnd',
        { playerId: '0' },
        [],
        true,
      );
      expect(triggerAbilities).toHaveBeenNthCalledWith(3, gameState, 'onEndTurnPhaseStart', {
        playerId: '0',
      });
      expect(triggerAbilities).toHaveBeenNthCalledWith(4, gameState, 'onTurnEnd', {
        playerId: '0',
      });
      expect(events.endTurn).toHaveBeenCalled();
    });

    it('releases the phase lock after collecting both timings for the legacy shortcut', () => {
      const card = {
        ...gameState.playerField.deck[0],
        gameCardId: 'attack-end-card',
        abilities: [
          { id: 'attack-end-ability', timing: 'onAttackEnd' as AbilityTiming, actions: [] },
        ],
      };
      const lockedTarget = createTestCard({
        gameCardId: 'attack-end-lock-target',
        restForDuration: 1,
      });
      gameState.playerField.frontLine = [card];
      gameState.playerField.energyLine = [lockedTarget];
      gameState.fieldEffects = [
        {
          type: 'stateChangeRestriction',
          restrictionKind: 'preventReady',
          sourceCardId: 'removed-source',
          playerId: '1',
          targetCardId: lockedTarget.gameCardId,
          targetOwner: '0',
          fromState: 'resting',
          toState: 'active',
          duringPhases: ['start', 'end'],
          duration: 'untilEndOfTargetOwnersNextAttackPhase',
        },
      ];
      gameState.stage = 'combat';
      gameState.combatState = createTestCombatState({ attackerId: '0' });

      move({ G: gameState, ctx, events }, card.gameCardId, '0', 'attack-end-ability');

      expect(triggerAbilities).toHaveBeenCalledWith(
        gameState,
        'onAttackEnd',
        {
          playerId: '0',
          turnPlayerId: '0',
          sourceCardId: card.gameCardId,
          specificAbilityId: 'attack-end-ability',
        },
        [],
        true,
      );
      expect(triggerAbilities).toHaveBeenCalledWith(
        gameState,
        'onCombatPhaseEnd',
        { playerId: '0' },
        [],
        true,
      );
      expect(lockedTarget.restForDuration).toBe(0);
      expect(gameState.fieldEffects).toEqual([]);
    });

    it('accepts stable ability ids when runtime ability ids are suffixed', () => {
      const card = {
        ...gameState.playerField.deck[0],
        gameCardId: 'test-card',
        abilities: [
          {
            id: 'test-ability-runtime-suffix',
            timing: 'onCombatPhaseEnd' as AbilityTiming,
            actions: [],
          },
        ],
      };
      gameState.playerField.frontLine = [card];
      gameState.stage = 'combat';
      gameState.combatState = createTestCombatState({ attackerId: '0' });

      vi.mocked(triggerAbilities).mockImplementationOnce((G) => {
        G.triggerBuffer.push({
          ability: card.abilities[0],
          sourceCardId: 'test-card',
          playerId: '0',
        });
        return true;
      });
      move({ G: gameState, ctx, events }, 'test-card', '0', 'test-ability');

      expect(gameState.pendingAbilities[0]).toMatchObject({
        sourceCardId: 'test-card',
        ability: { id: 'test-ability-runtime-suffix' },
        context: { preconfirmedOptional: true },
      });
      expect(gameState.triggerBuffer).toHaveLength(0);
      expect(events.endTurn).toHaveBeenCalled();
    });

    it('does not accept unrelated ability ids that only share a prefix', () => {
      const card = {
        ...gameState.playerField.deck[0],
        gameCardId: 'test-card',
        abilities: [
          {
            id: 'test-abilityish-runtime-suffix',
            timing: 'onCombatPhaseEnd' as AbilityTiming,
            actions: [],
          },
        ],
      };
      gameState.playerField.frontLine = [card];
      gameState.stage = 'combat';
      gameState.combatState = createTestCombatState({ attackerId: '0' });

      const result = move({ G: gameState, ctx, events }, 'test-card', '0', 'test-ability');

      expect(result).toBe('INVALID_MOVE');
      expect(triggerAbilities).not.toHaveBeenCalled();
    });

    it('drains Attack Phase start before the requested Attack Phase end ability from Main', () => {
      const card = {
        ...gameState.playerField.deck[0],
        gameCardId: 'test-card',
        abilities: [
          { id: 'test-ability', timing: 'onCombatPhaseEnd' as AbilityTiming, actions: [] },
        ],
      };
      gameState.playerField.frontLine = [card];
      gameState.stage = 'main';

      move({ G: gameState, ctx, events }, 'test-card', '0', 'test-ability');

      expect(triggerAbilities).toHaveBeenNthCalledWith(1, gameState, 'onMainPhaseEnd', {
        playerId: '0',
      });
      expect(triggerAbilities).toHaveBeenNthCalledWith(
        2,
        gameState,
        'onAttackPhaseStart',
        {
          playerId: '0',
          turnPlayerId: '0',
          phase: 'attack',
        },
        [],
        true,
      );
      expect(triggerAbilities).toHaveBeenNthCalledWith(
        3,
        gameState,
        'onOpponentAttackPhaseStart',
        { playerId: '0', turnPlayerId: '0', phase: 'attack' },
        [],
        true,
      );
      expect(triggerAbilities).toHaveBeenNthCalledWith(
        4,
        gameState,
        'onCombatPhaseEnd',
        { playerId: '0' },
        [],
        true,
      );
      expect(triggerAbilities).toHaveBeenNthCalledWith(5, gameState, 'onEndTurnPhaseStart', {
        playerId: '0',
      });
      expect(triggerAbilities).toHaveBeenNthCalledWith(6, gameState, 'onTurnEnd', {
        playerId: '0',
      });
      expect(events.endTurn).toHaveBeenCalled();
    });

    it('waits for interactive combat-end resolution and still finishes in end-turn flow', () => {
      const card = {
        ...gameState.playerField.deck[0],
        gameCardId: 'test-card',
        abilities: [
          { id: 'test-ability', timing: 'onCombatPhaseEnd' as AbilityTiming, actions: [] },
        ],
      };
      gameState.playerField.frontLine = [card];
      const lockedTarget = createTestCard({
        gameCardId: 'interactive-lock-target',
        restForDuration: 1,
      });
      gameState.playerField.energyLine = [lockedTarget];
      gameState.fieldEffects = [
        {
          type: 'stateChangeRestriction',
          restrictionKind: 'preventReady',
          sourceCardId: 'removed-source',
          playerId: '1',
          targetCardId: lockedTarget.gameCardId,
          targetOwner: '0',
          fromState: 'resting',
          toState: 'active',
          duringPhases: ['start', 'end'],
          duration: 'untilEndOfTargetOwnersNextAttackPhase',
        },
      ];
      gameState.stage = 'combat';
      gameState.combatState = createTestCombatState({ attackerId: '0' });

      vi.mocked(resolvePendingAbilityQueue).mockReturnValueOnce({
        status: 'WAITING_FOR_INPUT',
        playerId: '0',
        stage: 'resolveAbilities',
      });

      move({ G: gameState, ctx, events }, 'test-card', '0', 'test-ability');

      expect(gameState.stage).toBe('resolveAbilities');
      expect(gameState.postResolutionAction).toEqual({
        type: 'endTurn',
        playerId: '0',
        status: 'resolvingAttackPhaseEnd',
        attackPhaseEndTiming: 'onCombatPhaseEnd',
      });
      expect(lockedTarget.restForDuration).toBe(1);
      expect(gameState.fieldEffects).toHaveLength(1);
      expect(events.endTurn).not.toHaveBeenCalled();

      handleResolutionResult({
        G: gameState,
        events,
        ctx,
        result: { status: 'COMPLETE', playerId: '0' },
        returnStage: 'end',
      });

      expect(triggerAbilities).toHaveBeenNthCalledWith(2, gameState, 'onEndTurnPhaseStart', {
        playerId: '0',
      });
      expect(triggerAbilities).toHaveBeenNthCalledWith(3, gameState, 'onTurnEnd', {
        playerId: '0',
      });
      expect(events.endTurn).toHaveBeenCalled();
      expect(gameState.postResolutionAction).toBeUndefined();
      expect(lockedTarget.restForDuration).toBe(0);
      expect(gameState.fieldEffects).toEqual([]);
    });

    it('keeps normal combat-end locks during interactive resolution and releases them without readying early', () => {
      const lockedTarget = createTestCard({
        gameCardId: 'normal-combat-lock-target',
        restForDuration: 1,
      });
      gameState.playerField.energyLine = [lockedTarget];
      gameState.fieldEffects = [
        {
          type: 'stateChangeRestriction',
          restrictionKind: 'preventReady',
          sourceCardId: 'removed-source',
          playerId: '1',
          targetCardId: lockedTarget.gameCardId,
          targetOwner: '0',
          fromState: 'resting',
          toState: 'active',
          duringPhases: ['start', 'end'],
          duration: 'untilEndOfTargetOwnersNextAttackPhase',
        },
      ];
      gameState.postResolutionAction = {
        type: 'attackPhaseEnd',
        playerId: '0',
        attackPhaseEndTiming: 'onCombatPhaseEnd',
      };

      handleResolutionResult({
        G: gameState,
        events,
        ctx,
        result: { status: 'WAITING_FOR_INPUT', playerId: '0', stage: 'resolveAbilities' },
        returnStage: 'end',
      });

      expect(gameState.stage).toBe('resolveAbilities');
      expect(lockedTarget.restForDuration).toBe(1);
      expect(gameState.fieldEffects).toHaveLength(1);

      handleResolutionResult({
        G: gameState,
        events,
        ctx,
        result: { status: 'COMPLETE', playerId: '0' },
        returnStage: 'end',
      });

      expect(gameState.stage).toBe('end');
      expect(gameState.postResolutionAction).toBeUndefined();
      expect(lockedTarget.restForDuration).toBe(1);
      expect(gameState.fieldEffects).toEqual([]);
    });
  });
});

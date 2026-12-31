import { createTestCard, embeddedTestCard } from '../test/factories';
import { describe, it, expect } from 'vitest';
import { sharedMoves } from './sharedMoves';
import { createTestGameState, createTestCtx, createTestEvents } from '../test/factories';
import { orchestration as abilityOrch } from '../moves/ability';
import { handleResolutionResult } from './ability.utils';

describe('forceEndTurn Move', () => {
  const setupTest = () => {
    const gameState = createTestGameState();
    gameState.phase = 'play';
    gameState.stage = 'main';
    const ctx = createTestCtx({
      currentPlayer: '0',
      playOrder: ['0', '1'],
    });
    const events = createTestEvents();
    return { gameState, ctx, events };
  };

  it('should end turn directly from main stage', () => {
    const { gameState, ctx, events } = setupTest();

    sharedMoves.forceEndTurn({ G: gameState, ctx, events }, '0');

    expect(events.endTurn).toHaveBeenCalled();
    expect(gameState.combatState.attackerIndex).toBeNull();
  });

  it('should reject forceEndTurn if caller is not current player', () => {
    const { gameState, ctx, events } = setupTest();
    // Current player is '0', but '1' tries to call it
    const result = sharedMoves.forceEndTurn({ G: gameState, ctx, events }, '1');

    expect(result).toBe('INVALID_MOVE');
    expect(events.endTurn).not.toHaveBeenCalled();
  });

  it('should reset combat state when ending turn from combat', () => {
    const { gameState, ctx, events } = setupTest();
    gameState.stage = 'combat';
    gameState.combatState.attackerIndex = 0;
    gameState.targetLife = true;

    sharedMoves.forceEndTurn({ G: gameState, ctx, events }, '0');

    expect(events.endTurn).toHaveBeenCalled();
    expect(gameState.combatState.attackerIndex).toBeNull();
    expect(gameState.targetLife).toBe(false);
  });

  it('should open a mandatory hand-limit resolution if hand size > 8', () => {
    const { gameState, ctx, events } = setupTest();
    gameState.playerField.hand = Array.from({ length: 9 }, (_, index) => ({
      ...embeddedTestCard(gameState.playerField.deck[0]),
      gameCardId: `hand-${index}`,
    }));

    sharedMoves.forceEndTurn({ G: gameState, ctx, events }, '0');

    expect(events.endTurn).not.toHaveBeenCalled();
    expect(events.setActivePlayers).toHaveBeenCalledWith(
      expect.objectContaining({
        value: { '0': 'pickAbilityTarget' },
      }),
    );
    expect(gameState.stage).toBe('pickAbilityTarget');
    expect(gameState.activeResolution?.ability?.id).toBe('system-hand-limit-0');
  });

  it('should fire onTurnEnd triggers', () => {
    const { gameState, ctx, events } = setupTest();
    // Add a card that has an onTurnEnd ability
    gameState.playerField.frontLine = [
      createTestCard({
        ...embeddedTestCard(gameState.playerField.deck[0]),
        abilities: [
          {
            id: 'test-ability',
            timing: 'onTurnEnd',
            optional: true,
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      }),
    ];

    sharedMoves.forceEndTurn({ G: gameState, ctx, events }, '0');

    // Should transition to resolveAbilities instead of ending turn immediately
    expect(events.setActivePlayers).toHaveBeenCalledWith({
      value: { '0': 'resolveAbilities' },
    });
    expect(events.endTurn).not.toHaveBeenCalled();
  });

  it('releases a target-owned rest lock only when that target owner ends their attack phase', () => {
    const { gameState, ctx, events } = setupTest();
    const removedSource = { ...embeddedTestCard(gameState.playerField.deck[0]), gameCardId: 'fixtureFQ-removed' };
    const lockedTarget = {
      ...gameState.playerTwoField.deck[0],
      gameCardId: 'opponent-energy-lock',
      restForDuration: 1,
    };
    gameState.playerField.sidelined = [removedSource];
    gameState.playerTwoField.energyLine = [lockedTarget];
    gameState.fieldEffects = [
      {
        type: 'stateChangeRestriction',
        restrictionKind: 'preventReady',
        sourceCardId: removedSource.gameCardId,
        playerId: '0',
        targetCardId: lockedTarget.gameCardId,
        targetOwner: '1',
        fromState: 'resting',
        toState: 'active',
        duringPhases: ['start', 'end'],
        duration: 'untilEndOfTargetOwnersNextAttackPhase',
      },
    ];

    sharedMoves.forceEndTurn({ G: gameState, ctx, events }, '0');
    expect(lockedTarget.restForDuration).toBe(1);
    expect(gameState.fieldEffects).toHaveLength(1);

    ctx.currentPlayer = '1';
    sharedMoves.forceEndTurn({ G: gameState, ctx, events }, '1');
    expect(lockedTarget.restForDuration).toBe(0);
    expect(gameState.fieldEffects).toEqual([]);
  });

  it.skip('Deep Cycle: should end turn after resolving end-turn abilities', () => {
    const { gameState, ctx, events } = setupTest();

    // Add a card with an OPTIONAL onTurnEnd ability (to force a pause in resolveAbilities)
    gameState.playerField.frontLine = [
      createTestCard({
        ...embeddedTestCard(gameState.playerField.deck[0]),
        abilities: [
          {
            id: 'optional-end',
            timing: 'onTurnEnd',
            optional: true,
            actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
          },
        ],
      }),
    ];

    // 1. Trigger the ability
    sharedMoves.forceEndTurn({ G: gameState, ctx, events }, '0');

    // Should be waiting for input in resolveAbilities stage
    expect(gameState.pendingAbilities).toHaveLength(1);
    expect(events.setActivePlayers).toHaveBeenCalledWith(
      expect.objectContaining({
        value: { '0': 'resolveAbilities' },
      }),
    );
    expect(events.endTurn).not.toHaveBeenCalled();

    // 2. Resolve the ability (simulating user choosing to skip/confirm)
    // We'll call orchestration.skipAbility which should complete the resolution
    const res = abilityOrch.skipAbility(gameState, '0');

    if (res === 'INVALID_MOVE') {
      expect.fail('Expected resolution result, got INVALID_MOVE');
    }

    // 3. Handle the result
    handleResolutionResult({ G: gameState, events, ctx, result: res });

    // 3. Verify turn actually ends (THIS IS WHERE THE BUG WAS)
    expect(gameState.pendingAbilities).toHaveLength(0);
    // Note: If this fails, it's because handleResolutionResult reset to 'main' instead of calling endTurn
    // However, if we skip the engine fix, we might need a different way to end the turn.
    // Let's see what happens.
    expect(events.endTurn).toHaveBeenCalled();
  });
});

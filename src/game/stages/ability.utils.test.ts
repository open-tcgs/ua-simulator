import { describe, expect, it } from 'vitest';
import { executeAndResolve, handleResolutionResult } from './ability.utils';
import {
  createTestCombatState,
  createTestCtx,
  createTestEvents,
  createTestGameState,
} from '../test/factories';

describe('handleResolutionResult', () => {
  it('returns to main when the chain was launched from main', () => {
    const G = createTestGameState({ stage: 'resolveAbilities' });
    const ctx = createTestCtx({ currentPlayer: '0', phase: 'play' });
    const events = createTestEvents();

    handleResolutionResult({
      G,
      ctx,
      events,
      result: { status: 'COMPLETE', playerId: '0' },
      returnStage: 'main',
    });

    expect(G.stage).toBe('main');
    expect(events.setActivePlayers).toHaveBeenCalledWith({
      currentPlayer: 'main',
      others: 'idle',
    });
  });

  it('returns to combat when the chain was launched from combat', () => {
    const G = createTestGameState({ stage: 'resolveAbilities' });
    const ctx = createTestCtx({ currentPlayer: '0', phase: 'play' });
    const events = createTestEvents();

    handleResolutionResult({
      G,
      ctx,
      events,
      result: { status: 'COMPLETE', playerId: '0' },
      returnStage: 'combat',
    });

    expect(G.stage).toBe('combat');
    expect(events.setActivePlayers).toHaveBeenCalledWith({
      currentPlayer: 'combat',
      others: 'idle',
    });
  });

  it('returns to end when the chain was launched from end-turn handling', () => {
    const G = createTestGameState({ stage: 'resolveAbilities' });
    const ctx = createTestCtx({ currentPlayer: '0', phase: 'play' });
    const events = createTestEvents();

    handleResolutionResult({
      G,
      ctx,
      events,
      result: { status: 'COMPLETE', playerId: '0' },
      returnStage: 'end',
    });

    expect(G.stage).toBe('end');
    expect(events.setActivePlayers).toHaveBeenCalledWith({
      currentPlayer: 'end',
      others: 'idle',
    });
  });

  it('drains an in-flight combat FSM after its attacker leaves the field during resolution', () => {
    const G = createTestGameState({
      stage: 'pickAbilityTarget',
      combatState: createTestCombatState({
        attackerIndex: null,
        phase: 'RESOLVING_LIFE_TRIGGERS',
      }),
    });
    const ctx = createTestCtx({ currentPlayer: '0', phase: 'play' });
    const events = createTestEvents();

    handleResolutionResult({
      G,
      ctx,
      events,
      result: { status: 'COMPLETE', playerId: '0' },
    });

    expect(G.combatState.phase).toBe('ATTACK_DECLARATION');
    expect(G.stage).toBe('combat');
    expect(events.setActivePlayers).toHaveBeenCalledWith({
      currentPlayer: 'combat',
      others: 'idle',
    });
  });
});

describe('executeAndResolve', () => {
  it('honors a direct WAITING_FOR_INPUT result without re-entering the resolver loop', () => {
    const G = createTestGameState({
      stage: 'main',
      pendingAbilities: [
        {
          playerId: '0',
          sourceCardId: 'source-1',
          ability: {
            id: 'costed-on-attack',
            timing: 'onAttack',
            optional: true,
            cost: { placeFromHandToSideline: true },
            actions: [
              {
                type: 'playCard',
                target: 'choice',
                restrictions: { name: 'Shinji Ikari', zones: ['sidelined'] },
              },
            ],
          },
        },
      ],
      activeResolution: {
        phase: 'CHECKING_COST',
        sourceCardId: 'source-1',
        playerId: '0',
        targets: [],
        validTargets: ['hand-cost'],
        isPayingCost: true,
      },
    });
    const ctx = createTestCtx({ currentPlayer: '0', phase: 'play' });
    const events = createTestEvents();

    executeAndResolve(
      { G, ctx, events },
      () => ({
        status: 'WAITING_FOR_INPUT' as const,
        stage: 'pickAbilityTarget' as const,
        playerId: '0',
      }),
      'combat',
    );

    expect(G.stage).toBe('pickAbilityTarget');
    expect(G.activeResolution?.phase).toBe('CHECKING_COST');
    expect(G.activeResolution?.validTargets).toEqual(['hand-cost']);
  });
});

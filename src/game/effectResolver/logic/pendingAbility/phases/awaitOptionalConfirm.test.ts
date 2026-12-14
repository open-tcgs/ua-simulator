import { PendingAbility } from '@core-types';
import { describe, it, expect, vi } from 'vitest';
import { handleAwaitOptionalConfirm } from './awaitOptionalConfirm';
import { handleCheckPreamble } from './checkPreamble';
import { createTestCard, createTestField, createTestGameState } from '../../../../test/factories';
import * as queries from '../../../queries';

describe('handleAwaitOptionalConfirm', () => {
  it('records confirmed attack-end usage only after accepting the prompt', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_PREAMBLE' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'attacker',
      ability: {
        id: 'attack-end',
        timing: 'onAttackEnd',
        optional: true,
        confirmOptionalBeforeActions: true,
        namedOPT: 'attack-end-limit',
        oncePerTurn: true,
        actions: [{ type: 'draw', count: 1 }],
      },
    };
    G.pendingAbilities = [pending];

    handleCheckPreamble(G, pending, '0', 0);
    expect(handleAwaitOptionalConfirm(G, pending, '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
    });
    expect(G.turnHistory.usedNamedAbilities).toEqual([]);
    expect(G.turnHistory.usedAbilities).toEqual([]);

    handleAwaitOptionalConfirm(G, pending, '0', 0);
    expect(G.activeResolution?.phase).toBe('CHOOSING_BRANCH');
    expect(G.turnHistory.usedNamedAbilities).toEqual(['0:attack-end-limit']);
    expect(G.turnHistory.usedAbilities).toEqual(['attack-end']);
  });

  it('does not discard an optional ability because its inactive first branch has no targets', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'AWAITING_OPTIONAL_CONFIRM' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'observer',
      ability: {
        id: 'conditional-branches',
        timing: 'onPlayed',
        optional: true,
        actions: [
          { type: 'sideline', target: 'choice', conditions: [{ type: 'never' }] },
          { type: 'draw', count: 1 },
        ],
      },
    };
    G.pendingAbilities = [pending];
    handleAwaitOptionalConfirm(G, pending, '0', 0);
    expect(G.pendingAbilities).toHaveLength(1);
    expect(G.activeResolution?.ability?.id).toBe('conditional-branches');
  });
  it('should transition to CHOOSING_BRANCH if ability is not optional', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'AWAITING_OPTIONAL_CONFIRM' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: { id: 'a1', timing: 'onPlayed', actions: [], optional: false },
    };

    handleAwaitOptionalConfirm(G, pending, '0', 0);
    expect(G.activeResolution.phase).toBe('CHOOSING_BRANCH');
    expect(G.activeResolution.ability).toBeDefined();
  });

  it('should return WAITING_FOR_INPUT if optional ability needs confirmation', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'AWAITING_OPTIONAL_CONFIRM' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: { id: 'a1', timing: 'onPlayed', actions: [], optional: true },
    };

    const result = handleAwaitOptionalConfirm(G, pending, '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
      playerId: '0',
    });
    expect(G.activeResolution.ability).toBeDefined();
    expect(G.activeResolution.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
  });

  it('should skip optional ability if it has mandatory-looking interactive actions with no targets', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'AWAITING_OPTIONAL_CONFIRM' };
    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: 's1',
        ability: {
          id: 'a1',
          timing: 'onPlayed',
          optional: true,
          actions: [{ type: 'sideline', target: 'choice' }],
        },
      },
    ];
    const pending = G.pendingAbilities[0];

    vi.spyOn(queries, 'getValidTargetsForAction').mockReturnValue([]);

    handleAwaitOptionalConfirm(G, pending, '0', 0);

    expect(G.activeResolution).toBeUndefined();
    expect(G.pendingAbilities).toEqual([]);
  });

  it('advances to an eligible fallback when the primary has no targets', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'AWAITING_OPTIONAL_CONFIRM' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'fallback-test',
        timing: 'onPlayed',
        optional: true,
        actions: [{ type: 'sideline', target: 'choice' }],
        optionalFallback: { description: 'Draw instead', actions: [{ type: 'draw', count: 1 }] },
      },
    };
    G.pendingAbilities = [pending];
    vi.spyOn(queries, 'getValidTargetsForAction').mockReturnValue([]);
    handleAwaitOptionalConfirm(G, pending, '0', 0);
    expect(G.pendingAbilities).toHaveLength(1);
    expect(pending.ability.actions).toEqual([{ type: 'draw', count: 1 }]);
    expect(pending.ability.optionalFallback).toBeUndefined();
    G.activeResolution = { phase: 'AWAITING_OPTIONAL_CONFIRM' };
    expect(handleAwaitOptionalConfirm(G, pending, '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
    });
  });

  it('should transition to CHOOSING_BRANCH if already confirmed (ability present in resolution)', () => {
    const G = createTestGameState();
    const ability = { id: 'a1', timing: 'onPlayed' as const, actions: [], optional: true };
    G.activeResolution = {
      phase: 'AWAITING_OPTIONAL_CONFIRM',
      ability,
    };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability,
    };

    handleAwaitOptionalConfirm(G, pending, '0', 0);
    expect(G.activeResolution.phase).toBe('CHOOSING_BRANCH');
  });

  it('should record an abilityActivated event for queued onTrigger abilities', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'AWAITING_OPTIONAL_CONFIRM' };
    const pending: PendingAbility = {
      playerId: '1',
      sourceCardId: 'trigger-card',
      ability: { id: 'trigger-ability', timing: 'onTrigger', actions: [] },
    };

    handleAwaitOptionalConfirm(G, pending, '1', 0);

    expect(G.turnHistory.events).toContainEqual({
      type: 'abilityActivated',
      abilityId: 'trigger-ability',
      playerId: '1',
      timing: 'onTrigger',
      sourceCardId: 'trigger-card',
    });
    expect(G.activeResolution.phase).toBe('CHOOSING_BRANCH');
  });

  it('should not record abilityActivated for queued non-trigger abilities', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'AWAITING_OPTIONAL_CONFIRM' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'main-card',
      ability: { id: 'main-ability', timing: 'activateMain', actions: [] },
    };

    handleAwaitOptionalConfirm(G, pending, '0', 0);

    expect(G.turnHistory.events).not.toContainEqual(
      expect.objectContaining({ type: 'abilityActivated' }),
    );
  });
});

describe('single paid optional continuation', () => {
  it.each([false, true])(
    'offers activation only when the cost is affordable (payment=%s)',
    (hasPayment) => {
      const source = createTestCard({ gameCardId: 'source' });
      const payment = createTestCard({ gameCardId: 'payment' });
      const pending: PendingAbility = {
        playerId: '0',
        sourceCardId: source.gameCardId,
        ability: {
          id: 'optional-paid-play',
          timing: 'onRevealed',
          optional: true,
          actions: [],
          choices: [
            {
              id: 'accept',
              description: 'Pay and play rested',
              cost: {
                placeFromHandToSideline: true,
                discardRestrictions: { zones: ['hand'], targetField: 'self', excludeSource: true },
              },
              actions: [{ type: 'playCard', target: 'self', playState: 'resting' }],
            },
          ],
        },
      };
      const G = createTestGameState({
        playerField: createTestField({ hand: hasPayment ? [source, payment] : [source] }),
        pendingAbilities: [pending],
        activeResolution: { phase: 'AWAITING_OPTIONAL_CONFIRM' },
      });
      const result = handleAwaitOptionalConfirm(G, pending, '0', 0);
      if (hasPayment) {
        expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities' });
        expect(G.pendingAbilities).toHaveLength(1);
      } else {
        expect(G.pendingAbilities).toHaveLength(0);
        expect(G.activeResolution).toBeUndefined();
      }
      expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(
        hasPayment ? ['source', 'payment'] : ['source'],
      );
      expect(G.playerField.sidelined).toHaveLength(0);
    },
  );
});

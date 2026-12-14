import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createTestCtx, createTestEvents, createTestGameState, TestMoveFn } from '../test/factories';
import { ActiveResolution, PendingAbility, PendingPlayCard } from '@core-types';
import { getResolverPlayerId } from './resolverOwner';
import * as abilityStage from './ability';
import * as deckOrderingStage from './deckOrdering';
import * as sharedMovesModule from './sharedMoves';
import * as combatUtils from './combat.utils';
import * as triggerOrderingStage from './triggerOrdering';
import * as effectResolver from '../effectResolver';
import * as abilityOrchestration from '../moves/ability';
import * as deckOrchestration from '../moves/deckOrdering';
import * as triggerOrchestration from '../moves/triggerOrdering';

describe('resolver owner helper', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('prefers the active resolution owner for either player', () => {
    const p0Resolution: ActiveResolution = {
      playerId: '0',
      sourceCardId: 'card-1',
      phase: 'CHECKING_COST',
    };
    const p1Resolution: ActiveResolution = {
      playerId: '1',
      sourceCardId: 'card-1',
      phase: 'CHECKING_COST',
    };
    const p0State = createTestGameState({ activeResolution: p0Resolution });
    const p1State = createTestGameState({ activeResolution: p1Resolution });

    expect(getResolverPlayerId(p0State, createTestCtx({ currentPlayer: '1' }))).toBe('0');
    expect(getResolverPlayerId(p1State, createTestCtx({ currentPlayer: '0' }))).toBe('1');
  });

  it('falls back through pending play, pending ability, trigger buffer, then current player', () => {
    const pendingPlayCard: PendingPlayCard = {
      cardId: 'play-1',
      playerId: '1',
      resting: false,
      fromZone: 'hand',
    };
    const pendingAbility: PendingAbility = {
      playerId: '1',
      sourceCardId: 'queued-1',
      ability: { id: 'queued', timing: 'activateMain', actions: [] },
    };
    const G = createTestGameState({
      pendingPlayCard,
      triggerBufferPlayerId: '0',
      pendingAbilities: [pendingAbility],
    });
    const ctx = createTestCtx({ currentPlayer: '0' });

    expect(getResolverPlayerId(G, ctx)).toBe('1');

    G.pendingPlayCard = undefined;
    expect(getResolverPlayerId(G, ctx)).toBe('1');

    G.triggerBufferPlayerId = null;
    expect(getResolverPlayerId(G, ctx)).toBe('1');

    G.pendingAbilities = [];
    expect(getResolverPlayerId(G, ctx)).toBe('0');
  });
});

describe('stage wrapper ownership', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('routes resolveAbilities.skipAbility through player 1 even when player 0 is current', () => {
    const G = createTestGameState({
      activeResolution: {
        playerId: '1',
        sourceCardId: 'card-1',
        phase: 'CHECKING_COST',
        resolutionDecision: { decisionId: 'owner-skip', revision: 0 },
      } as ActiveResolution,
    });
    const ctx = createTestCtx({ currentPlayer: '0' });
    const events = createTestEvents();
    const spy = vi.spyOn(abilityOrchestration.orchestration, 'skipAbility').mockReturnValue({
      status: 'COMPLETE',
      playerId: '1',
    });

    abilityStage.abilityMoves.skipAbility(
      { G, ctx, events },
      { decisionId: 'owner-skip', revision: 0 },
    );

    expect(spy).toHaveBeenCalledWith(G, '1', { decisionId: 'owner-skip', revision: 0 });
  });

  it('routes pickChoice through player 0 even when player 1 is current', () => {
    const G = createTestGameState({
      activeResolution: {
        playerId: '0',
        sourceCardId: 'card-1',
        phase: 'CHOOSING_BRANCH',
      } as ActiveResolution,
    });
    const ctx = createTestCtx({ currentPlayer: '1' });
    const events = createTestEvents();
    const spy = vi.spyOn(abilityOrchestration.orchestration, 'pickChoice').mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const pickChoice = abilityStage.pickAbilityChoiceStage.moves?.pickChoice as TestMoveFn;
    pickChoice({ G, ctx, events }, 'choice-1');

    expect(spy).toHaveBeenCalledWith(G, '0', 'choice-1');
  });

  it('forwards a guarded choice without duplicating Boardgame.io stage ownership', () => {
    const G = createTestGameState({
      stage: 'pickAbilityChoice',
      activeResolution: {
        playerId: '0',
        sourceCardId: 'card-1',
        phase: 'CHOOSING_BRANCH',
      } as ActiveResolution,
    });
    const ctx = createTestCtx({ currentPlayer: '0', activePlayers: { '0': 'pickAbilityChoice' } });
    const events = createTestEvents();
    const spy = vi.spyOn(abilityOrchestration.orchestration, 'pickChoice').mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const pickChoice = abilityStage.pickAbilityChoiceStage.moves?.pickChoice as TestMoveFn;
    pickChoice({ G, ctx, events, playerID: '0' }, 'choice-1', {
      decisionId: 'choice-decision',
      revision: 0,
    });

    expect(spy).toHaveBeenCalledWith(G, '0', 'choice-1', {
      decisionId: 'choice-decision',
      revision: 0,
    });
  });

  it('routes shared selectAndPlayCard through the resolution owner and resolves via abilityOrchestration', () => {
    const G = createTestGameState({
      activeResolution: {
        playerId: '1',
        sourceCardId: 'card-1',
        phase: 'CHECKING_COST',
        resolutionDecision: { decisionId: 'owner-play-decision', revision: 0 },
      } as ActiveResolution,
    });
    const ctx = createTestCtx({ currentPlayer: '0' });
    const events = createTestEvents();
    const spy = vi.spyOn(abilityOrchestration.orchestration, 'selectAndPlayCard').mockReturnValue({
      status: 'COMPLETE',
      playerId: '1',
    });

    sharedMovesModule.sharedMoves.selectAndPlayCard(
      { G, ctx, events },
      'card-1',
      'frontLine',
      undefined,
      { decisionId: 'owner-play-decision', revision: 0 },
    );

    expect(spy).toHaveBeenCalledWith(G, '1', 'card-1', 'frontLine', undefined, {
      decisionId: 'owner-play-decision',
      revision: 0,
    });
  });

  it('routes orderCards and the follow-up queue resolve through player 0', () => {
    const G = createTestGameState({
      activeResolution: {
        playerId: '0',
        sourceCardId: 'card-1',
        phase: 'ITERATING_ACTIONS',
        ability: {
          id: 'search-1',
          timing: 'activateMain',
          actions: [{ type: 'lookAtTopDeck', lookId: 'search', count: 1, visibility: 'look' }],
        },
        revealedCards: [{ gameCardId: 'top-card' }],
      } as ActiveResolution,
    });
    const ctx = createTestCtx({ currentPlayer: '1' });
    const events = createTestEvents();
    const orderSpy = vi.spyOn(deckOrchestration.orchestration, 'orderCards').mockReturnValue({
      selectionCount: 0,
    });
    const queueSpy = vi.spyOn(effectResolver, 'resolvePendingAbilityQueue').mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    const orderConfig = deckOrderingStage.orderDeckCardsStage.moves!.orderCards;
    const orderCards = (
      typeof orderConfig === 'function' ? orderConfig : orderConfig.move
    ) as TestMoveFn;
    orderCards({ G, ctx, events }, { selectedIds: [], order: ['top-card'], position: 'top' });

    expect(orderSpy).toHaveBeenCalledWith(G, '0', {
      selectedIds: [],
      order: ['top-card'],
      position: 'top',
    });
    expect(queueSpy).toHaveBeenCalledWith(G, '0', 0);
  });

  it('routes combat resolution through the resolver owner instead of current player', () => {
    const G = createTestGameState({
      activeResolution: {
        playerId: '1',
        sourceCardId: 'card-1',
        phase: 'CHECKING_COST',
      } as ActiveResolution,
      pendingAbilities: [
        {
          playerId: '1',
          sourceCardId: 'queued-1',
          ability: { id: 'queued', timing: 'activateMain', actions: [] },
        } as PendingAbility,
      ],
    });
    const ctx = createTestCtx({ currentPlayer: '0' });
    const events = createTestEvents();
    const spy = vi.spyOn(effectResolver.EffectResolver, 'resolveCombatState').mockReturnValue({
      status: 'COMPLETE',
      playerId: '1',
    });

    combatUtils.combatResolveIfNeeded({ G, ctx, events }, { invalid: false });

    expect(spy).toHaveBeenCalledWith(G, { playerId: '1' });
  });

  it('routes trigger ordering follow-up through player 1 when the trigger buffer is owned by player 1', () => {
    const G = createTestGameState({
      triggerBufferPlayerId: '1',
      triggerBuffer: [
        {
          playerId: '1',
          sourceCardId: 'trigger-1',
          ability: { id: 'trigger-ability', timing: 'onPlayed', actions: [] },
        } as PendingAbility,
      ],
    });
    const ctx = createTestCtx({ currentPlayer: '0' });
    const events = createTestEvents();
    const chooseSpy = vi
      .spyOn(triggerOrchestration.orchestration, 'chooseTriggerOrder')
      .mockReturnValue({});
    const resolveSpy = vi.spyOn(effectResolver, 'resolveCombatTriggers').mockReturnValue({
      status: 'COMPLETE',
      playerId: '1',
    });

    const chooseTriggerOrder = triggerOrderingStage.orderTriggersStage.moves
      ?.chooseTriggerOrder as TestMoveFn;
    chooseTriggerOrder({ G, ctx, events }, { order: [0] });

    expect(chooseSpy).toHaveBeenCalledWith(G, '1', { order: [0] });
    expect(resolveSpy).toHaveBeenCalledWith(G, '1');
  });

  it.each([
    { bufferOwner: '0', queuedOwner: '1', currentPlayer: '1' },
    { bufferOwner: '1', queuedOwner: '0', currentPlayer: '0' },
  ])(
    'keeps trigger ordering bound to the buffer owner when queued ability ownership is $queuedOwner',
    ({ bufferOwner, queuedOwner, currentPlayer }) => {
      const G = createTestGameState({
        triggerBufferPlayerId: bufferOwner,
        triggerBuffer: [
          {
            playerId: bufferOwner,
            sourceCardId: 'trigger-1',
            ability: { id: 'trigger-ability', timing: 'onPlayed', actions: [] },
          } as PendingAbility,
        ],
        pendingAbilities: [
          {
            playerId: queuedOwner,
            sourceCardId: 'queued-1',
            ability: { id: 'queued-ability', timing: 'onAttack', actions: [] },
          } as PendingAbility,
        ],
      });
      const ctx = createTestCtx({ currentPlayer });
      const events = createTestEvents();
      const chooseSpy = vi
        .spyOn(triggerOrchestration.orchestration, 'chooseTriggerOrder')
        .mockReturnValue({});
      const resolveSpy = vi.spyOn(effectResolver, 'resolveCombatTriggers').mockReturnValue({
        status: 'COMPLETE',
        playerId: bufferOwner,
      });

      const chooseTriggerOrder = triggerOrderingStage.orderTriggersStage.moves
        ?.chooseTriggerOrder as TestMoveFn;
      chooseTriggerOrder({ G, ctx, events }, { order: [0] });

      expect(chooseSpy).toHaveBeenCalledWith(G, bufferOwner, { order: [0] });
      expect(resolveSpy).toHaveBeenCalledWith(G, bufferOwner);
    },
  );

  it('falls back to the resolver owner when no trigger buffer owner is present', () => {
    const G = createTestGameState({
      triggerBufferPlayerId: null,
      pendingAbilities: [
        {
          playerId: '1',
          sourceCardId: 'queued-1',
          ability: { id: 'queued-ability', timing: 'onAttack', actions: [] },
        } as PendingAbility,
      ],
    });
    const ctx = createTestCtx({ currentPlayer: '0' });
    const events = createTestEvents();
    const chooseSpy = vi
      .spyOn(triggerOrchestration.orchestration, 'chooseTriggerOrder')
      .mockReturnValue({});
    const resolveSpy = vi.spyOn(effectResolver, 'resolveCombatTriggers').mockReturnValue({
      status: 'COMPLETE',
      playerId: '1',
    });

    const chooseTriggerOrder = triggerOrderingStage.orderTriggersStage.moves
      ?.chooseTriggerOrder as TestMoveFn;
    chooseTriggerOrder({ G, ctx, events }, { order: [0] });

    expect(chooseSpy).toHaveBeenCalledWith(G, '1', { order: [0] });
    expect(resolveSpy).toHaveBeenCalledWith(G, '1');
  });
});

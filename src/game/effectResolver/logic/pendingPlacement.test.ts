import { resumeFieldPlacementMoveToZone, moveToZoneHandler } from '../../actions/moveToZone';
import { suspendedMovement } from '../../movement/continuations';
import type { MoveToZoneAction } from '@core-types';
import { executeActions } from '../execute';
import { describe, expect, it } from 'vitest';
import { createTestAbility, createTestCard, createTestGameState } from '../../test/factories';
import { handleCheckPendingPlay } from './pendingAbility/phases/checkPendingPlay';
import {
  canCancelFieldReplacement,
  cancelFieldReplacement,
  cancelPendingPlayCard,
  replaceFieldCard,
  resolveCardPlacement,
} from './abilityMoves/placementOrchestration';
import { moveCard } from '../mutators/moveCard';
import { deRaidHandler } from '../../actions/deraid';
import type { DeRaidAction } from '../../../types/actions/families';
import {
  bindInterruptedPlacement,
  canCompletePendingPlacement,
  capturePlacementAction,
  completePendingPlacement,
  recordPendingPlacement,
} from './pendingPlacement';

function makeInterruptedPlay(requiredAfterPreviousAction = false) {
  const source = createTestCard({ gameCardId: 'incoming' });
  const ability = createTestAbility({
    id: 'placement-owner',
    actions: [
      {
        type: 'playCard',
        target: 'self',
        destinationZone: 'frontLine',
        ...(requiredAfterPreviousAction ? { executeIfCount: { operator: '>=', value: 1 } } : {}),
      },
      { type: 'draw', count: 1 },
    ],
  });
  const G = createTestGameState({
    activeResolution: {
      playerId: '0',
      sourceCardId: source.gameCardId,
      ability,
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
      lastActionResultCount: 7,
    },
    pendingPlayCard: {
      cardId: source.gameCardId,
      playerId: '0',
      resting: false,
      fromZone: 'hand',
      targetZone: 'frontLine',
      resolutionDecision: { decisionId: 'placement', revision: 0 },
    },
  });
  G.playerField.hand = [source];
  G.playerField.frontLine = [];
  expect(
    bindInterruptedPlacement(G, capturePlacementAction(G, 'playCard'), source.gameCardId, {
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
      playerId: '0',
    }),
  ).toBe(true);
  return G;
}

function makeFullLinePlay() {
  const G = makeInterruptedPlay();
  G.playerField.frontLine = ['occupant', 'two', 'three', 'four'].map((gameCardId) =>
    createTestCard({ gameCardId }),
  );
  return G;
}

function makeSavedPlacement(key: string) {
  const G = makeFullLinePlay();
  const active = G.activeResolution!;
  const pending = G.pendingPlayCard!;
  const owner = {
    actionIndex: 0,
    abilityId: active.ability!.id,
    resolverPlayerId: '0',
    sourceCardId: 'incoming',
  };
  if (key === 'fieldPlacementContinuation') {
    active.ability!.actions[0] = {
      type: 'moveToZone',
      target: 'self',
      destinationZone: 'frontLine',
    };
    Object.assign(pending, {
      placementKind: 'movement',
      zoneChangeCause: {
        category: 'ability',
        sourceCardId: 'incoming',
        sourcePlayerId: '0',
        movementBatchId: 'batch',
      },
      fieldPlacementContinuation: {
        ...owner,
        remainingTargetIds: [],
        runningCount: 0,
        moveSourceCardId: 'incoming',
        targetZone: 'frontLine',
        requestedDestination: 'frontLine',
        faceUpTopCard: false,
        movementBatchId: 'batch',
      },
    });
  } else Object.assign(pending, { actionContinuation: owner });
  pending.autoPlacement = 'frontLine';
  delete active.suspendedPlacement;
  return G;
}

function makeRaidBasePlacement() {
  const base = createTestCard({ gameCardId: 'raid-base', visibility: 'private' });
  const host = createTestCard({
    gameCardId: 'raid-top',
    isRaided: true,
    raidedCard: base.gameCardId,
    cardsUnder: [base],
  });
  const action: DeRaidAction = {
    type: 'deRaid',
    target: 'self',
    detachBase: true,
    destinationZone: 'energyLine',
    visibility: 'public',
  };
  const ability = createTestAbility({
    id: 'detach',
    actions: [
      action,
      {
        type: 'draw',
        count: 1,
        executeIfCount: { operator: '==', value: 1 },
      },
    ],
  });
  const G = createTestGameState({
    activeResolution: {
      playerId: '0',
      sourceCardId: host.gameCardId,
      ability,
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
    },
    pendingAbilities: [{ playerId: '0', sourceCardId: host.gameCardId, ability }],
  });
  G.playerField.frontLine = [host];
  G.playerField.energyLine = Array.from({ length: 4 }, (_, index) =>
    createTestCard({ gameCardId: `energy-${index}` }),
  );
  G.playerField.deck = [createTestCard({ gameCardId: 'draw-on-settlement' })];
  G.playerField.hand = [];
  return { G, action, base, host };
}

describe('pending placement lifecycle', () => {
  it('rejects either cancellation move for a self play committed by a successful prerequisite', () => {
    const G = structuredClone(makeInterruptedPlay(true));
    const decision = G.pendingPlayCard?.resolutionDecision;
    const before = structuredClone(G);
    expect(canCancelFieldReplacement(G)).toBe(false);
    expect(cancelFieldReplacement(G, decision)).toBe('INVALID_MOVE');
    expect(cancelPendingPlayCard(G, '0')).toBe('INVALID_MOVE');
    expect(G).toEqual(before);
  });

  it('allows the existing cancellation of a placement without a completed prerequisite', () => {
    const G = makeInterruptedPlay();
    expect(canCancelFieldReplacement(G)).toBe(true);
    expect(cancelFieldReplacement(G, G.pendingPlayCard?.resolutionDecision)).not.toBe(
      'INVALID_MOVE',
    );
    expect(G.pendingPlayCard).toBeUndefined();
  });

  it('counts no de-Raid and retains the Raid link when base movement is prevented', () => {
    const { G, action, base, host } = makeRaidBasePlacement();
    G.fieldEffects.push({
      type: 'movementRestriction',
      sourceZone: 'under',
      destinationZone: 'energyLine',
      targetPlayer: 'self',
      sourceCardId: 'movement-lock',
      playerId: '0',
      scope: 'ownAbility',
      duration: 'turn',
    });
    const before = structuredClone(G);
    expect(
      deRaidHandler(G, action, host.gameCardId, '0', 0, {
        resolvingPlayerId: '0',
        executeActions: () => 0,
      }),
    ).toBe(0);
    expect(G).toEqual(before);
    expect(base.visibility).toBe('private');
  });

  it('keeps a private direct base linked through overflow and counts it once after resumption', () => {
    const { G, action, base, host } = makeRaidBasePlacement();
    action.saveResultAs = 'base';
    base.energyGeneration = 1;
    G.activeResolution!.ability!.actions[1] = {
      type: 'draw',
      dynamicCount: {
        source: 'savedResultPrintedStat',
        stat: 'energyGeneration',
        resultKey: 'base',
        baseValue: 0,
        perCount: 1,
      },
    };
    expect(deRaidHandler(G, action, host.gameCardId, '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
    });
    expect(host.raidedCard).toBe(base.gameCardId);
    expect(base.visibility).toBe('private');
    expect(G.turnHistory.events).toEqual([]);

    expect(G.activeResolution?.savedActionResults?.base).toEqual([]);
    const restored = structuredClone(G);
    const decision = restored.pendingPlayCard?.resolutionDecision;
    expect(replaceFieldCard(restored, 'energy-0', decision)).not.toBe('INVALID_MOVE');
    expect(restored.playerField.frontLine[0]).toMatchObject({ isRaided: false, cardsUnder: [] });
    expect(restored.playerField.energyLine.at(-1)).toMatchObject({ gameCardId: base.gameCardId });
    expect(restored.playerField.hand.map((card) => card.gameCardId)).toEqual([
      'draw-on-settlement',
    ]);
    expect(restored.pendingPlayCard).toBeUndefined();
    expect(replaceFieldCard(restored, 'energy-1', decision)).toBe('INVALID_MOVE');
  });

  it('settles a stale de-Raid placement without displacing a field card', () => {
    const { G, action, base, host } = makeRaidBasePlacement();
    expect(deRaidHandler(G, action, host.gameCardId, '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
    });
    host.cardsUnder = [];
    host.isRaided = false;
    host.raidedCard = undefined;
    G.playerField.hand.push(base);
    const decision = G.pendingPlayCard?.resolutionDecision;

    expect(replaceFieldCard(G, 'energy-0', decision)).not.toBe('INVALID_MOVE');
    expect(G.playerField.energyLine.map((card) => card.gameCardId)).toEqual([
      'energy-0',
      'energy-1',
      'energy-2',
      'energy-3',
    ]);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual([base.gameCardId]);
    expect(G.turnHistory.events).toEqual([]);
    expect(G.pendingPlayCard).toBeUndefined();
  });
  it.each(['cancelled', 'aborted'] as const)(
    'completes a serialized interrupted action once when %s',
    (outcome) => {
      const G = structuredClone(makeInterruptedPlay());
      const pending = G.pendingPlayCard!;
      expect(G.activeResolution?.actionIndex).toBe(0);
      expect(G.activeResolution?.lastActionResultCount).toBe(0);
      expect(completePendingPlacement(G, pending, outcome, 0)).toBeUndefined();
      expect(G.activeResolution?.actionIndex).toBe(1);
      expect(G.activeResolution?.lastActionResultCount).toBe(0);
      expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['incoming']);
      const completed = structuredClone(G);
      expect(completePendingPlacement(G, pending, outcome, 0)).toMatchObject({ status: 'INVALID' });
      expect(G).toEqual(completed);
    },
  );

  it('returns the prompt only for the suspended request and leaves the full field intact', () => {
    const G = makeInterruptedPlay();
    G.playerField.frontLine = Array.from({ length: 4 }, (_, i) =>
      createTestCard({ gameCardId: `occupant-${i}` }),
    );
    const actions = G.activeResolution!.ability!.actions;
    const before = structuredClone(G);
    expect(executeActions(G, structuredClone(actions), 'incoming', '0')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
    });
    expect(G).toEqual(before);
    expect(executeActions(G, [actions[1]], 'incoming', '0')).toMatchObject({ status: 'INVALID' });
    expect(executeActions(G, [], 'incoming', '0')).toMatchObject({ status: 'INVALID' });
    expect(
      executeActions(
        G,
        [{ type: 'playCard', target: 'self', destinationZone: 'energyLine' }],
        'incoming',
        '0',
      ),
    ).toMatchObject({ status: 'INVALID' });
    expect(executeActions(G, actions, 'other', '0')).toMatchObject({ status: 'INVALID' });
    expect(executeActions(G, actions, 'incoming', '1')).toEqual({
      status: 'INVALID',
      playerId: '1',
    });
    expect(G).toEqual(before);

    actions[0] = { type: 'draw', count: 1 };
    const changed = structuredClone(G);
    expect(executeActions(G, actions, 'incoming', '0')).toMatchObject({ status: 'INVALID' });
    expect(canCompletePendingPlacement(G, G.pendingPlayCard!)).toBe(false);
    expect(G).toEqual(changed);
  });

  it.each(['actionContinuation', 'fieldPlacementContinuation'])(
    'rejects a stale saved %s before automatic play, cancellation or placement',
    (key) => {
      const G = makeSavedPlacement(key);
      const active = G.activeResolution!;
      const pending = G.pendingPlayCard!;
      const valid = structuredClone(G);
      expect(replaceFieldCard(valid, 'occupant', pending.resolutionDecision)).not.toBe(
        'INVALID_MOVE',
      );
      expect(valid.playerField.frontLine.map((card) => card.gameCardId)).toEqual([
        'two',
        'three',
        'four',
        'incoming',
      ]);
      active.sourceCardId = 'other';
      const before = structuredClone(G);
      expect(handleCheckPendingPlay(G, '0')).toMatchObject({ status: 'INVALID' });
      expect(executeActions(G, active.ability!.actions, 'incoming', '0')).toMatchObject({
        status: 'INVALID',
      });
      expect(cancelPendingPlayCard(G, '0')).toBe('INVALID_MOVE');
      expect(cancelFieldReplacement(G, pending.resolutionDecision)).toBe('INVALID_MOVE');
      expect(replaceFieldCard(G, 'occupant', pending.resolutionDecision)).toBe('INVALID_MOVE');
      expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('INVALID_MOVE');
      expect(G).toEqual(before);
    },
  );

  it('rejects a missing cause before displacing a card or moving the batch suffix', () => {
    const { G, host } = makeRaidBasePlacement();
    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'self',
      destinationZone: 'energyLine',
    };
    G.activeResolution!.ability!.actions[0] = action;
    G.playerField.frontLine.push(createTestCard({ gameCardId: 'next' }));
    expect(moveToZoneHandler(G, action, host.gameCardId, '0', 0)).toMatchObject({
      stage: 'pickFieldReplacement',
    });
    const movement = suspendedMovement(G)!;
    movement.remainingTargetIds = ['next'];
    const pending = G.pendingPlayCard!;
    expect(pending.zoneChangeCause?.movementBatchId).toBeTruthy();
    delete pending.zoneChangeCause;
    const before = structuredClone(G);
    expect(replaceFieldCard(G, 'energy-0', pending.resolutionDecision)).toBe('INVALID_MOVE');
    expect(resumeFieldPlacementMoveToZone(G, movement, 1, undefined)).toMatchObject({
      status: 'INVALID',
    });
    expect(G).toEqual(before);
  });

  it('records a committed placement and advances only its captured action once', () => {
    const G = makeInterruptedPlay();
    const pending = G.pendingPlayCard!;
    const before = G.turnHistory.events.length;
    moveCard(G, pending.cardId, 'frontLine');
    const count = recordPendingPlacement(G, pending, 'frontLine', before);
    expect(count).toBe(1);
    expect(completePendingPlacement(G, pending, 'placed', count)).toBeUndefined();
    expect(G.activeResolution?.actionIndex).toBe(1);
    expect(G.activeResolution?.lastActionResultCount).toBe(1);
    expect(G.activeResolution?.lastMovedCardId).toBe('incoming');
    expect(G.pendingPlayCard).toBeUndefined();
  });

  it('reopens placement without consuming the action when the caller requests retry', () => {
    const G = makeInterruptedPlay();
    const pending = G.pendingPlayCard!;
    expect(completePendingPlacement(G, pending, 'retry', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
      playerId: '0',
    });
    expect(G.pendingPlayCard).toBe(pending);
    expect(pending.targetZone).toBeUndefined();
    expect(pending.resolutionDecision).toEqual({ decisionId: 'placement', revision: 1 });
    expect(G.activeResolution?.actionIndex).toBe(0);
    expect(G.activeResolution?.lastActionResultCount).toBe(0);
  });

  it('does not advance a queued play whose executor already advanced', () => {
    const G = makeInterruptedPlay();
    delete G.activeResolution!.suspendedPlacement;
    G.activeResolution!.actionIndex = 1;
    completePendingPlacement(G, G.pendingPlayCard!, 'cancelled', 0);
    expect(G.activeResolution?.actionIndex).toBe(1);
    expect(G.activeResolution?.lastActionResultCount).toBe(0);
  });

  it.each(['actionIndex', 'sourceCardId', 'playerId', 'ability'] as const)(
    'rejects a stale %s owner before changing any state',
    (field) => {
      const G = makeFullLinePlay();
      const active = G.activeResolution!;
      const replacements = {
        actionIndex: 1,
        sourceCardId: 'other',
        playerId: '1',
        ability: createTestAbility({ id: 'other' }),
      };
      Object.assign(active, { [field]: replacements[field] });
      active.lastActionResultCount = 7;
      const before = structuredClone(G);
      expect(canCompletePendingPlacement(G, G.pendingPlayCard!)).toBe(false);
      expect(canCancelFieldReplacement(G)).toBe(false);
      expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('INVALID_MOVE');
      expect(cancelFieldReplacement(G, G.pendingPlayCard!.resolutionDecision)).toBe('INVALID_MOVE');
      expect(replaceFieldCard(G, 'occupant', G.pendingPlayCard!.resolutionDecision)).toBe(
        'INVALID_MOVE',
      );
      expect(completePendingPlacement(G, G.pendingPlayCard!, 'cancelled', 0)).toMatchObject({
        status: 'INVALID',
      });
      expect(G).toEqual(before);
    },
  );

  it('uses the same lifecycle for automatic placements and consumes each saved card once', () => {
    const G = makeInterruptedPlay();
    G.playerField.hand.push(createTestCard({ gameCardId: 'second' }));
    G.activeResolution!.savedActionResults = { selected: ['incoming', 'second'] };
    Object.assign(G.pendingPlayCard!, {
      targetZone: undefined,
      autoPlacement: 'frontLine',
      savedResultKey: 'selected',
      remainingCardIds: ['second'],
    });
    expect(handleCheckPendingPlay(G, '0')).toMatchObject({ stage: 'resolveAbilities' });
    expect(G.activeResolution?.actionIndex).toBe(0);
    expect(G.activeResolution?.consumedSavedActionResults?.selected).toEqual(['incoming']);
    expect(handleCheckPendingPlay(G, '0')).toBeUndefined();
    expect(G.activeResolution?.actionIndex).toBe(1);
    expect(G.activeResolution?.consumedSavedActionResults?.selected).toEqual([
      'incoming',
      'second',
    ]);
    expect(G.pendingPlayCard).toBeUndefined();
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual(['incoming', 'second']);
    const plays = G.turnHistory.events.filter((event) => event.type === 'playedCard');
    expect(plays.map((event) => event.cardId)).toEqual(['incoming', 'second']);
  });

  it('keeps the same owner until the final card in a queued batch completes', () => {
    const G = makeInterruptedPlay();
    G.pendingPlayCard!.remainingCardIds = ['second'];
    const first = G.pendingPlayCard!;
    expect(completePendingPlacement(G, first, 'placed', 1)).toMatchObject({
      stage: 'resolveAbilities',
    });
    expect(G.pendingPlayCard?.cardId).toBe('second');
    expect(G.activeResolution?.actionIndex).toBe(0);
    expect(completePendingPlacement(G, first, 'placed', 1)).toMatchObject({ status: 'INVALID' });
    completePendingPlacement(G, G.pendingPlayCard!, 'placed', 1);
    expect(G.activeResolution?.actionIndex).toBe(1);
    expect(G.pendingPlayCard).toBeUndefined();
  });
});

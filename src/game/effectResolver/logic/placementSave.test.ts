import type { State, StorageAPI } from 'boardgame.io';
import { encodePlacementForSave, restorePlacementFromSave } from '../../movement/placementSnapshot';
import {
  createCardRegistryStorage,
  encodeCardRegistrySnapshot,
  decodeCardRegistrySnapshot,
} from '../../movement/cardRegistryStorage';
import { createTestCtx } from '../../test/factories';
import { orchestration } from '../../moves/ability';
import { nanoid } from 'nanoid';
import { describe, expect, it, vi } from 'vitest';
import type { EffectAction, GameState } from '@core-types';
import { createTestAbility, createTestCard, createTestGameState } from '../../test/factories';
import { moveToZoneHandler } from '../../actions/moveToZone';
import { deRaidHandler, getPendingDeRaidAction } from '../../actions/deraid';
import { playCardHandler } from '../../actions/playCard';
import {
  cancelFieldReplacement,
  cancelPendingPlayCard,
  replaceFieldCard,
} from './abilityMoves/placementOrchestration';
import { handleCheckPendingPlay } from './pendingAbility/phases/checkPendingPlay';
import { executeActions } from '../execute';
import saved from './placementSave.fixtures';
import type { SavedPlacement } from '../../../types/gameState/resolution/pendingPlayCard';
import { gainAbilityHandler } from '../../actions/gainAbility';
import { triggerAbilityHandler } from '../../actions/triggerAbility';
import { resolvePendingAbilityQueue } from './pendingAbility/resolvePendingAbilityQueue';

vi.mock('nanoid', { spy: true });

function expectedMoveCause(legacy: boolean) {
  return {
    category: 'ability',
    sourceCardId: 'host',
    sourcePlayerId: '0',
    sourceAbilityId: 'move',
    timing: 'activateMain',
    movementBatchId: legacy ? 'bAbWxodo' : 'newBatch',
  };
}

type Kind = keyof typeof saved;
const ids = ['first', 'second', 'third'];
const card = (gameCardId: string) => createTestCard({ gameCardId });

function setupPlacement(kind: Kind) {
  const action: EffectAction =
    kind === 'move'
      ? { type: 'moveToZone', target: 'choice', chosenTargets: ids, destinationZone: 'energyLine' }
      : kind === 'detach'
        ? {
            type: 'deRaid',
            target: 'self',
            detachBase: true,
            destinationZone: 'energyLine',
            visibility: 'public',
          }
        : { type: 'playCard', target: 'sourceRaidBase', destinationZone: 'energyLine' };
  const ability = createTestAbility({
    id: kind,
    timing: 'activateMain',
    actions: [
      action,
      {
        type: 'draw',
        count: 1,
        executeIfCount: { operator: '==', value: kind === 'move' ? 2 : 1 },
      },
    ],
  });
  const owner = { ability, sourceCardId: 'host', playerId: '0' };
  const G = createTestGameState({
    activeResolution: { ...owner, phase: 'ITERATING_ACTIONS', actionIndex: 0 },
    pendingAbilities: [owner],
  });
  const base = createTestCard({ gameCardId: 'base', visibility: 'private' });
  G.playerField.frontLine = [
    createTestCard({ gameCardId: 'host', isRaided: true, raidedCard: 'base', cardsUnder: [base] }),
  ];
  G.playerField.energyLine = Array.from({ length: kind === 'move' ? 3 : 4 }, (_, i) =>
    card('energy-' + i),
  );
  G.playerField.hand = [];
  G.playerField.sidelined = ids.map(card);
  G.playerField.deck = [card('draw')];
  return { G, ability, action };
}

function makePrompt(kind: Kind, legacy = false) {
  const { G, action } = setupPlacement(kind);
  const ctx = {
    resolvingPlayerId: '0',
    sourceAbilityId: kind,
    sourceTiming: 'activateMain' as const,
    executeActions: () => 0,
  };
  if (action.type === 'moveToZone') {
    vi.mocked(nanoid).mockReturnValueOnce(expectedMoveCause(legacy).movementBatchId);
    moveToZoneHandler(G, action, 'host', '0', 0, ctx);
  } else if (action.type === 'deRaid') deRaidHandler(G, action, 'host', '0', 0, ctx);
  else playCardHandler(G, action, 'host', '0', 0, ctx);
  expect(G.activeResolution?.suspendedPlacement).toMatchObject({ actionType: action.type });
  return G;
}

// The pending cards are JSON captured from the same three handlers on f58bddec388d.
// Keep the original decision and cause on every replay, including the first committed move.
function loadPrompt(kind: Kind, legacy: boolean): GameState {
  const G = makePrompt(kind, legacy);
  if (legacy) {
    delete G.activeResolution!.suspendedPlacement;
    G.pendingPlayCard = JSON.parse(JSON.stringify(saved[kind]));
  }
  return JSON.parse(JSON.stringify(G));
}

function replace(G: GameState, id: string) {
  expect(replaceFieldCard(G, id, G.pendingPlayCard?.resolutionDecision)).not.toBe('INVALID_MOVE');
}

function expectRaidLink(G: GameState, linked: boolean) {
  const host = G.playerField.frontLine[0];
  expect(host.gameCardId).toBe('host');
  expect(host.isRaided).toBe(linked);
  expect(host.raidedCard).toBe(linked ? 'base' : undefined);
  expect(host.cardsUnder?.map((card) => card.gameCardId)).toEqual(linked ? ['base'] : []);
}

function expectEnergyLine(G: GameState, cancelled: boolean) {
  expect(G.playerField.energyLine.map((card) => card.gameCardId)).toEqual(
    cancelled ? ['energy-0', 'energy-2', 'first', 'third'] : ['energy-2', ...ids],
  );
}

function expectMatchingRetry(G: GameState, actionIndex?: number) {
  const before = structuredClone(G);
  const active = G.activeResolution!;
  expect(
    executeActions(
      G,
      [structuredClone(active.ability!.actions[active.actionIndex!])],
      'host',
      '0',
      0,
      active.context,
      actionIndex,
    ),
  ).toEqual({
    status: 'WAITING_FOR_INPUT',
    stage: 'pickFieldReplacement',
    playerId: '0',
  });
  expect(G).toEqual(before);
}

describe.each([true, false])('saved placement with legacy encoding %s', (legacy) => {
  it('rejects a de-Raid suffix without a cause before any placement changes', () => {
    const G = loadPrompt('detach', legacy);
    const pending: SavedPlacement = G.pendingPlayCard!;
    delete pending.zoneChangeCause;
    const cursor = pending.fieldPlacementContinuation ?? G.activeResolution!.suspendedPlacement!;
    if (!('remainingTargetIds' in cursor)) throw new Error('Missing movement');
    cursor.remainingTargetIds = ['third'];
    const before = structuredClone(G);
    expect(executeActions(G, G.activeResolution!.ability!.actions, 'host', '0')).toMatchObject({
      status: 'INVALID',
    });
    expect(replaceFieldCard(G, 'energy-0', pending.resolutionDecision)).toBe('INVALID_MOVE');
    expect(cancelFieldReplacement(G, pending.resolutionDecision)).toBe('INVALID_MOVE');
    expect(G).toEqual(before);
  });

  it('rejects a different ability with identical actions on the same source', () => {
    const G = loadPrompt('play', legacy);
    const ability = G.activeResolution!.ability!;
    const other = { ...structuredClone(ability), id: 'other-play' };
    G.playerField.frontLine[0].abilities = [ability, other];
    const before = structuredClone(G);
    const retry = (specificAbilityId: string) =>
      executeActions(G, structuredClone(ability.actions), 'host', '0', 0, {
        playerId: '0',
        specificAbilityId,
      });
    expect(retry(other.id)).toEqual({ status: 'INVALID', playerId: '0' });
    expect(G).toEqual(before);
    expect(retry('play')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
    });
    expect(G).toEqual(before);
  });

  it.each([true, false])(
    'preserves the prefix, suffix and original cause when cancel is %s',
    (cancel) => {
      const G = loadPrompt('move', legacy);
      const cause = expectedMoveCause(legacy);
      expect(G.pendingPlayCard!.zoneChangeCause).toEqual(cause);
      expect(G.pendingPlayCard!.cardId).toBe('second');
      expectMatchingRetry(G);
      if (cancel) {
        expect(cancelFieldReplacement(G, G.pendingPlayCard!.resolutionDecision)).toMatchObject({
          stage: 'resolveAbilities',
        });
        expect(cancelPendingPlayCard(G, '0')).toMatchObject({ stage: 'pickFieldReplacement' });
      } else replace(G, 'energy-0');
      expect(G.pendingPlayCard?.cardId).toBe('third');
      expect(G.pendingPlayCard?.zoneChangeCause).toEqual(cause);
      expect(G.activeResolution?.suspendedPlacement).toMatchObject({
        runningCount: cancel ? 1 : 2,
      });
      replace(G, 'energy-1');
      expectEnergyLine(G, cancel);
      const moves = G.turnHistory.events.flatMap((e) =>
        e.type === 'movedToZone' && ids.includes(e.cardId) ? [e] : [],
      );
      expect(moves.map((e) => e.cardId)).toEqual(cancel ? ['first', 'third'] : ids);
      for (const event of moves) expect(event.zoneChangeCause).toEqual(cause);
      expect(G.playerField.sidelined.map((c) => c.gameCardId)).toEqual(cancel ? ['second'] : []);
      expect(G.playerField.hand).toHaveLength(cancel ? 1 : 0);
      expect(G.pendingPlayCard).toBeUndefined();
      expect(G.activeResolution).toBeUndefined();
    },
  );

  it.each(['detach', 'play'] as const)(
    'settles %s exactly once and keeps the Raid link until acceptance',
    (kind) => {
      for (const cancel of [true, false]) {
        const G = loadPrompt(kind, legacy);
        expect(G.playerField.frontLine[0].raidedCard).toBe('base');
        expect(getPendingDeRaidAction(G)?.detachBase).toBe(kind === 'detach' ? true : undefined);
        expect(executeActions(G, G.activeResolution!.ability!.actions, 'host', '0')).toMatchObject({
          stage: 'pickFieldReplacement',
        });
        if (cancel) {
          const originalEnergy = structuredClone(G.playerField.energyLine);
          const originalFront = structuredClone(G.playerField.frontLine);
          cancelFieldReplacement(G, G.pendingPlayCard!.resolutionDecision);
          if (G.pendingPlayCard) cancelPendingPlayCard(G, '0');
          expect(G.playerField.energyLine).toEqual(originalEnergy);
          expect(G.playerField.frontLine).toEqual(originalFront);
        } else replace(G, 'energy-0');
        expect(G.pendingPlayCard).toBeUndefined();
        expect(G.activeResolution).toBeUndefined();
        expectRaidLink(G, cancel);
        expect(G.playerField.energyLine.filter((c) => c.gameCardId === 'base')).toHaveLength(
          cancel ? 0 : 1,
        );
        expect(G.turnHistory.events.filter((e) => e.type === 'playedCard')).toHaveLength(
          kind === 'play' && !cancel ? 1 : 0,
        );
        expect(G.playerField.hand).toHaveLength(cancel ? 0 : 1);
      }
    },
  );
});

it('recognizes a legacy movement even without placementKind and skips automatic play', () => {
  const G = loadPrompt('move', true);
  delete G.pendingPlayCard!.placementKind;
  G.pendingPlayCard!.autoPlacement = 'frontLine';
  const before = structuredClone(G);
  expect(handleCheckPendingPlay(G, '0')).toMatchObject({ stage: 'pickFieldReplacement' });
  expect(G).toEqual(before);
});

it('recovers a legacy move cause from the retained batch and source', () => {
  const G = loadPrompt('move', true);
  const pending: SavedPlacement = G.pendingPlayCard!;
  const cause = expectedMoveCause(true);
  delete pending.placementKind;
  delete pending.zoneChangeCause;
  delete pending.fieldPlacementContinuation!.movementCause;
  expectMatchingRetry(G);
  const start = G.turnHistory.events.length;
  replace(G, 'energy-0');
  const replacement = G.turnHistory.events.slice(start).filter((e) => e.type === 'movedToZone');
  expect(replacement.map((e) => e.cardId)).toEqual(['energy-0', 'second']);
  for (const event of replacement) expect(event.zoneChangeCause).toEqual(cause);
  expect(G.turnHistory.events.some((e) => e.type === 'playedCard')).toBe(false);
  expect(G.pendingPlayCard?.zoneChangeCause).toEqual(cause);
  replace(G, 'energy-1');
  expectEnergyLine(G, false);
  const moves = G.turnHistory.events.flatMap((e) =>
    e.type === 'movedToZone' && ids.includes(e.cardId) ? [e] : [],
  );
  expect(moves.map((e) => e.cardId)).toEqual(ids);
  for (const move of moves) expect(move.zoneChangeCause).toEqual(cause);
});

it('uses the active cursor for identical actions and rejects stale decisions', () => {
  const G = makePrompt('play');
  const actions = G.activeResolution!.ability!.actions;
  actions.splice(1, 0, structuredClone(actions[0]));
  const stale = G.pendingPlayCard!.resolutionDecision!;
  expect(cancelFieldReplacement(G, stale)).toMatchObject({ stage: 'pickFieldReplacement' });
  const active = G.activeResolution!;
  expect(active.suspendedPlacement?.actionIndex).toBe(1);
  expect(G.pendingPlayCard!.resolutionDecision).not.toEqual(stale);
  expectMatchingRetry(G, 1);
  const before = structuredClone(G);
  expect(replaceFieldCard(G, 'energy-0', stale)).toBe('INVALID_MOVE');
  expect(cancelFieldReplacement(G, stale)).toBe('INVALID_MOVE');
  expect(G).toEqual(before);
  active.actionIndex = 0;
  expect(executeActions(G, [actions[0]], 'host', '0')).toMatchObject({ status: 'INVALID' });
});

function queueGrantedCopy(): GameState {
  const { G, ability } = setupPlacement('play');
  const grantedAbility = { ...ability, oncePerTurn: true };
  G.pendingAbilities = [];
  expect(
    gainAbilityHandler(G, { type: 'gainAbility', target: 'self', grantedAbility }, 'host', '0'),
  ).toBe(1);
  triggerAbilityHandler(
    G,
    { type: 'triggerAbility', target: 'self', abilityId: 'play' },
    'host',
    '0',
    0,
  );
  delete G.activeResolution;
  return G;
}

it('retries a granted copy using the selector from its queued trigger', () => {
  const G = queueGrantedCopy();
  expect(G.pendingAbilities[0]?.context?.specificAbilityId).toBe('play');
  expect(resolvePendingAbilityQueue(G, '0')).toMatchObject({ stage: 'pickFieldReplacement' });
  expect(G.activeResolution?.suspendedPlacement?.abilityId).toBe('play-granted-to-host-by-host');
  expectMatchingRetry(G);
  const active = G.activeResolution!;
  expect(
    executeActions(G, active.ability!.actions, 'host', '0', 0, {
      ...active.context!,
      specificAbilityId: 'pla',
    }),
  ).toMatchObject({ status: 'INVALID' });
});

it('fills the last slot before an identical second move waits for its own decision', () => {
  const first: EffectAction = {
    type: 'moveToZone',
    target: 'frontLine',
    count: 1,
    destinationZone: 'energyLine',
  };
  const ability = createTestAbility({
    id: 'twice',
    timing: 'activateMain',
    actions: [first, structuredClone(first)],
  });
  const context = { playerId: '0', specificAbilityId: ability.id };
  const G = createTestGameState({
    pendingAbilities: [{ ability, sourceCardId: 'host', playerId: '0', context }],
  });
  G.playerField.frontLine = ['first', 'second', 'host'].map(card);
  G.playerField.energyLine = ['a', 'b', 'c'].map(card);
  const energy = () => G.playerField.energyLine.map((c) => c.gameCardId);
  const waiting = { status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement', playerId: '0' };
  expect(resolvePendingAbilityQueue(G, '0')).toMatchObject(waiting);
  expect(energy()).toEqual(['a', 'b', 'c', 'first']);
  expect(G.activeResolution).toMatchObject({
    actionIndex: 1,
    suspendedPlacement: { actionIndex: 1 },
  });
  expect(G.pendingPlayCard?.cardId).toBe('second');
  const decision = G.pendingPlayCard!.resolutionDecision!;
  expect(decision).toBeDefined();
  const stale = { ...decision, revision: decision.revision + 1 };
  const before = structuredClone(G);
  const retry = (index?: number) =>
    executeActions(G, [structuredClone(first)], 'host', '0', 0, context, index);
  expect(retry(0)).toEqual({ status: 'INVALID', playerId: '0' });
  expect(retry()).toEqual({ status: 'INVALID', playerId: '0' });
  expect(retry(1)).toEqual(waiting);
  expect(resolvePendingAbilityQueue(G, '0')).toMatchObject(waiting);
  expect(orchestration.replaceCard(G, 'a')).toBe('INVALID_MOVE');
  expect(orchestration.cancelReplacement(G)).toBe('INVALID_MOVE');
  expect(orchestration.replaceCard(G, 'a', stale)).toBe('INVALID_MOVE');
  expect(orchestration.cancelReplacement(G, stale)).toBe('INVALID_MOVE');
  expect(G).toEqual(before);
  expect(orchestration.replaceCard(G, 'a', decision)).not.toBe('INVALID_MOVE');
  expect(energy()).toEqual(['b', 'c', 'first', 'second']);
  expect(G.activeResolution).toBeUndefined();
  expect(G.pendingPlayCard).toBeUndefined();
});

function confirmMoveToFullLine(selected: string[], duplicate?: 'original' | 'selected') {
  const action: EffectAction = {
    type: 'moveToZone',
    target: 'choice',
    destinationZone: 'energyLine',
    restrictions: {
      zones: ['sidelined'],
      targetField: 'self',
      minSelection: selected.length,
      maxSelection: selected.length,
    },
  };
  const actions = [action];
  if (duplicate)
    actions.push(duplicate === 'original' ? { ...action } : { ...action, chosenTargets: selected });
  const ability = createTestAbility({ id: 'confirmed', timing: 'activateMain', actions });
  const G = createTestGameState({
    stage: 'resolveAbilities',
    pendingAbilities: [{ ability, playerId: '0', sourceCardId: 'host' }],
  });
  G.playerField.frontLine = [card('host')];
  G.playerField.energyLine = ['a', 'b', 'c', 'd'].map(card);
  G.playerField.sidelined = ['incoming', 'other', 'last'].map(card);
  expect(orchestration.resolveNextAbility(G, '0')).toMatchObject({ stage: 'pickAbilityTarget' });
  G.stage = 'pickAbilityTarget';
  for (const id of selected) {
    expect(orchestration.pickAbilityTarget(G, id, G.activeResolution!.resolutionDecision)).not.toBe(
      'INVALID_MOVE',
    );
  }
  expect(
    orchestration.confirmAbilityTargets(G, '0', G.activeResolution!.resolutionDecision),
  ).toMatchObject({ stage: 'pickFieldReplacement' });
  expect(G.activeResolution!.ability!.actions[0].chosenTargets).toBeUndefined();
  expect(G.pendingPlayCard?.cardId).toBe(selected[0]);
  return { G, action };
}

it.each([['incoming'], ['incoming', 'last']].map((selected) => ({ selected })))(
  'checks the confirmed choice $selected on a placement retry',
  ({ selected }) => {
    const { G: state, action } = confirmMoveToFullLine(selected);
    const G: GameState = JSON.parse(JSON.stringify(state));
    const executed = { ...action, chosenTargets: selected };
    const retry = (payload: EffectAction, index = 0, source = 'host') =>
      executeActions(G, [payload], source, '0', 0, undefined, index);
    const before = structuredClone(G);
    const waiting = { status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement', playerId: '0' };
    expect(retry(executed)).toEqual(waiting);
    expect(retry(action)).toMatchObject({ status: 'INVALID' });
    expect(retry({ ...action, chosenTargets: ['other', ...selected.slice(1)] })).toMatchObject({
      status: 'INVALID',
    });
    expect(retry(executed, 1)).toMatchObject({ status: 'INVALID' });
    expect(retry(executed, 0, 'other')).toMatchObject({ status: 'INVALID' });
    expect(G).toEqual(before);
    replace(G, 'a');
    if (selected.length > 1) {
      expect(G.pendingPlayCard?.cardId).toBe('last');
      const next = structuredClone(G);
      expect(retry({ ...action, chosenTargets: [...selected].reverse() })).toMatchObject({
        status: 'INVALID',
      });
      expect(retry(executed)).toEqual(waiting);
      expect(retry({ ...action, chosenTargets: ['incoming', 'other'] })).toMatchObject({
        status: 'INVALID',
      });
      expect(G).toEqual(next);
      replace(G, 'b');
    }
    expect(G.activeResolution).toBeUndefined();
    expect(G.pendingPlayCard).toBeUndefined();
    expect(G.playerField.energyLine.map((c) => c.gameCardId)).toEqual([
      ...['a', 'b', 'c', 'd'].slice(selected.length),
      ...selected,
    ]);
  },
);

function roundTrip(G: GameState) {
  return restorePlacementFromSave(JSON.parse(JSON.stringify(encodePlacementForSave(G))));
}

it.each(['move', 'detach', 'play'] as const)(
  'writes a single compatible %s owner without changing live state',
  (kind) => {
    const G = loadPrompt(kind, false);
    const before = structuredClone(G);
    const wire = encodePlacementForSave(G);
    const saved: SavedPlacement = wire.pendingPlayCard!;
    expect(wire.activeResolution?.suspendedPlacement).toBeUndefined();
    expect(saved.resolutionDecision).toEqual(before.pendingPlayCard?.resolutionDecision);
    if (kind === 'play') {
      expect(saved.actionContinuation).toMatchObject(before.activeResolution!.suspendedPlacement!);
      expect(saved.fieldPlacementContinuation).toBeUndefined();
    } else {
      expect(saved.actionContinuation).toBeUndefined();
      expect(saved.fieldPlacementContinuation).toMatchObject({
        ...before.activeResolution!.suspendedPlacement,
        movementCause: before.pendingPlayCard!.zoneChangeCause,
        movementBatchId: kind === 'move' ? 'newBatch' : '',
      });
    }
    expect(encodePlacementForSave(wire)).toBe(wire);
    const loaded = restorePlacementFromSave(JSON.parse(JSON.stringify(wire)));
    expect(loaded).toEqual(before);
    saved.fieldPlacementContinuation?.remainingTargetIds.push('stale');
    expect(G).toEqual(before);
    expect(loaded).toEqual(before);
    const registry = encodeCardRegistrySnapshot({
      G,
      ctx: createTestCtx(),
      plugins: {},
      _stateID: 1,
      _undo: [],
      _redo: [],
    });
    expect(registry.G.activeResolution.suspendedPlacement).toBeUndefined();
    expect(decodeCardRegistrySnapshot(JSON.parse(JSON.stringify(registry))).G).toEqual(before);
  },
);

it('ignores conflicting saved owners and rejects replay across a second overflow', () => {
  const G = loadPrompt('move', false);
  const original = structuredClone(G);
  Object.assign(G.pendingPlayCard!, {
    actionContinuation: saved.play.actionContinuation,
    fieldPlacementContinuation: {
      ...saved.move.fieldPlacementContinuation,
      remainingTargetIds: ['stale'],
      runningCount: 99,
    },
  });
  expect(restorePlacementFromSave(G)).toEqual(original);
  const loaded = roundTrip(G);
  expect(loaded).toEqual(original);
  const stale = loaded.pendingPlayCard!.resolutionDecision;
  replace(loaded, 'energy-0');
  const next = roundTrip(loaded);
  expect(next.activeResolution?.suspendedPlacement).toMatchObject({
    runningCount: 2,
    remainingTargetIds: [],
  });
  const before = structuredClone(next);
  expect(replaceFieldCard(next, 'energy-1', stale)).toBe('INVALID_MOVE');
  expect(cancelFieldReplacement(next, stale)).toBe('INVALID_MOVE');
  expect(next).toEqual(before);
  replace(next, 'energy-1');
  expectEnergyLine(next, false);
  expect(next.activeResolution).toBeUndefined();
  expect(next.pendingPlayCard).toBeUndefined();
  expect(encodePlacementForSave(next)).toBe(next);
});

it('keeps the owner when a legacy simultaneous line move needs another displacement', () => {
  const action: EffectAction = {
    type: 'moveToZone',
    target: 'choice',
    chosenTargets: ['first', 'second'],
    simultaneous: true,
    destinationZone: 'otherLine',
  };
  const ability = createTestAbility({
    id: 'lines',
    timing: 'activateMain',
    actions: [action, { type: 'draw', count: 1, executeIfCount: { operator: '==', value: 2 } }],
  });
  const owner = { ability, sourceCardId: 'host', playerId: '0' };
  const G = createTestGameState({
    activeResolution: { ...owner, phase: 'ITERATING_ACTIONS', actionIndex: 0 },
    pendingAbilities: [owner],
  });
  G.playerField.frontLine = ['host', 'first', 'second'].map(card);
  G.playerField.energyLine = ['a', 'b', 'c', 'd'].map(card);
  G.playerField.hand = [];
  G.playerField.deck = [card('draw')];
  expect(executeActions(G, [action], 'host', '0', 0, undefined, 0)).toMatchObject({
    stage: 'pickFieldReplacement',
  });
  const legacy = encodePlacementForSave(G);
  const old = { actionIndex: 0, abilityId: 'lines', resolverPlayerId: '0', sourceCardId: 'host' };
  Object.assign(legacy.pendingPlayCard!, { actionContinuation: old });
  const firstDecision = legacy.pendingPlayCard!.resolutionDecision;
  replace(legacy, 'a');
  expect(legacy.activeResolution?.suspendedPlacement).toMatchObject(old);
  const wire = encodePlacementForSave(legacy);
  expect(wire.pendingPlayCard).toMatchObject({
    actionContinuation: old,
    lineMovementBatch: { removals: ['a'] },
  });
  const next = restorePlacementFromSave(JSON.parse(JSON.stringify(wire)));
  expect(replaceFieldCard(next, 'b', firstDecision)).toBe('INVALID_MOVE');
  replace(next, 'b');
  expect(next.playerField.energyLine.map((c) => c.gameCardId)).toEqual([
    'c',
    'd',
    'first',
    'second',
  ]);
  expect(next.playerField.hand.map((c) => c.gameCardId)).toEqual(['draw']);
  expect(next.activeResolution).toBeUndefined();
  expect(next.pendingPlayCard).toBeUndefined();
});

it('refuses to project a stale owner or a missing cause for remaining moves', () => {
  const G = loadPrompt('move', false);
  const owner = G.activeResolution!.suspendedPlacement!;
  G.activeResolution!.suspendedPlacement = { ...owner, actionIndex: owner.actionIndex + 1 };
  expect(() => encodePlacementForSave(G)).toThrow('invalid owner or movement cause');
  G.activeResolution!.suspendedPlacement = owner;
  delete G.pendingPlayCard!.zoneChangeCause;
  expect(() => encodePlacementForSave(G)).toThrow('invalid owner or movement cause');
  expect(G.activeResolution!.suspendedPlacement).toBe(owner);
});

it.each(['move', 'detach', 'play'] as const)(
  'projects a restored %s owner even when the card registry is already normalized',
  (kind) => {
    const G = loadPrompt(kind, false);
    const registry = encodeCardRegistrySnapshot({
      G,
      ctx: createTestCtx(),
      plugins: {},
      _stateID: 1,
      _undo: [],
      _redo: [],
    });
    const restored = { ...registry, G: restorePlacementFromSave(registry.G) };
    const before = structuredClone(restored);
    expect(restored.G.activeResolution?.suspendedPlacement).toBeDefined();
    const encoded = encodeCardRegistrySnapshot(restored);
    expect(encoded).toEqual(registry);
    expect(encodeCardRegistrySnapshot(encoded)).toBe(encoded);
    for (const options of [undefined, { writeRegistry: false }]) {
      const setState = vi.fn<StorageAPI.Sync['setState']>();
      const backing: StorageAPI.Sync = {
        type: () => 0,
        setState,
        connect: vi.fn(),
        createMatch: vi.fn(),
        setMetadata: vi.fn(),
        fetch: vi.fn(),
        listMatches: vi.fn(),
        wipe: vi.fn(),
      };
      const storage = createCardRegistryStorage(backing, options);
      storage.setState('match', restored, []);
      const written: State = setState.mock.calls[0][1];
      expect(written.G).toEqual(options ? encodePlacementForSave(G) : registry.G);
      expect(decodeCardRegistrySnapshot(JSON.parse(JSON.stringify(written))).G).toEqual(G);
      storage.setState('match', written, []);
      expect(setState.mock.calls[1][1]).toEqual(written);
    }
    expect(restored).toEqual(before);
  },
);

it.each(['original', 'selected'] as const)(
  'rejects an index-less retry matching a second %s slot',
  (duplicate) => {
    const selected = ['incoming'];
    const { G, action } = confirmMoveToFullLine(selected, duplicate);
    const before = structuredClone(G);
    const retry = (index?: number) =>
      executeActions(G, [{ ...action, chosenTargets: selected }], 'host', '0', 0, undefined, index);
    expect(retry()).toMatchObject({ status: 'INVALID' });
    expect(retry(1)).toMatchObject({ status: 'INVALID' });
    expect(retry(0)).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement' });
    expect(G).toEqual(before);
  },
);

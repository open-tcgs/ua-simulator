import { describe, expect, it } from 'vitest';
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
import saved from './placementSave.fixtures.json';

type Kind = keyof typeof saved;
const ids = ['first', 'second', 'third'];
const card = (gameCardId: string) => createTestCard({ gameCardId });

function makePrompt(kind: Kind) {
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
  const ctx = {
    resolvingPlayerId: '0',
    sourceAbilityId: kind,
    sourceTiming: 'activateMain' as const,
    executeActions: () => 0,
  };
  if (action.type === 'moveToZone') moveToZoneHandler(G, action, 'host', '0', 0, ctx);
  else if (action.type === 'deRaid') deRaidHandler(G, action, 'host', '0', 0, ctx);
  else playCardHandler(G, action, 'host', '0', 0, ctx);
  expect(G.activeResolution?.suspendedPlacement).toMatchObject({ actionType: action.type });
  return G;
}

// The pending cards are JSON captured from the same three handlers on f58bddec388d.
// Keep the original decision and cause on every replay, including the first committed move.
function loadPrompt(kind: Kind, legacy: boolean): GameState {
  const G = makePrompt(kind);
  if (legacy) {
    delete G.activeResolution!.suspendedPlacement;
    G.pendingPlayCard = JSON.parse(JSON.stringify(saved[kind]));
    if (kind === 'move') {
      const first = G.turnHistory.events.find((e) => e.type === 'movedToZone');
      if (first?.type === 'movedToZone') first.zoneChangeCause = G.pendingPlayCard?.zoneChangeCause;
    }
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

describe.each([true, false])('saved placement with legacy encoding %s', (legacy) => {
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
      const cause = G.pendingPlayCard!.zoneChangeCause;
      expect(G.pendingPlayCard!.cardId).toBe('second');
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
          cancelFieldReplacement(G, G.pendingPlayCard!.resolutionDecision);
          if (G.pendingPlayCard) cancelPendingPlayCard(G, '0');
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

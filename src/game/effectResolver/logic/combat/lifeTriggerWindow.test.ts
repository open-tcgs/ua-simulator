import { describe, expect, it } from 'vitest';
import type { CardAbility } from '@core-types';
import { createTestCard, createTestGameState } from '../../../test/factories';
import { resolveCombatTriggers } from './resolveCombatTriggers';
import { captureCombatLifeTriggerWindow, chooseNextCombatLifeTrigger } from './lifeTriggerWindow';
import { INVALID_MOVE } from 'boardgame.io/core';
import { getGameEndState } from '../../../gameEnd';
import { orchestration as abilityOrchestration } from '../../../moves/ability';
import { applyAbilityReplacements } from '../triggerAbility/applyAbilityReplacements';

function pendingLifeTrigger(sourceCardId: string, id: string, actions: CardAbility['actions']) {
  return {
    playerId: '1',
    sourceCardId,
    ability: {
      id,
      timing: 'onTrigger' as const,
      description: id,
      actions,
    },
    context: { playerId: '1', turnPlayerId: '0', sourceCardId },
    defaultDestinationZone: 'sidelined',
  };
}

function setupWindow(sourceIds: string[]) {
  const G = createTestGameState();
  const cards = sourceIds.map((sourceCardId) => createTestCard({ gameCardId: sourceCardId }));
  G.resolution = cards;
  G.playerTwoField.hand = [];
  G.playerTwoField.deck = [
    createTestCard({ gameCardId: 'draw-3' }),
    createTestCard({ gameCardId: 'draw-2' }),
    createTestCard({ gameCardId: 'draw-1' }),
  ];
  G.triggerBuffer = sourceIds.map((sourceCardId, index) =>
    pendingLifeTrigger(sourceCardId, `trigger-${index + 1}`, [{ type: 'draw', count: 1 }]),
  );
  captureCombatLifeTriggerWindow(G, '1', sourceIds);
  return G;
}

describe('combat life trigger window', () => {
  it('requires one choose-next decision for two groups, then resolves the sole remainder automatically', () => {
    const G = setupWindow(['life-a', 'life-b']);
    const window = G.lifeTriggerWindows[0];

    expect(G.triggerBuffer).toEqual([]);
    expect(resolveCombatTriggers(G, '0')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'orderTriggers',
      playerId: '1',
    });

    expect(
      chooseNextCombatLifeTrigger(G, '1', {
        batchId: window.id,
        groupId: window.unresolvedGroups[1].id,
      }),
    ).not.toBe(INVALID_MOVE);

    expect(resolveCombatTriggers(G, '1')).toMatchObject({ status: 'COMPLETE' });
    expect(G.lifeTriggerWindows).toEqual([]);
    expect(G.playerTwoField.hand.map((card) => card.gameCardId)).toEqual(['draw-1', 'draw-2']);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual(['life-b', 'life-a']);
  });

  it('reopens choose-next after the first of three groups resolves', () => {
    const G = setupWindow(['life-a', 'life-b', 'life-c']);
    const window = G.lifeTriggerWindows[0];

    resolveCombatTriggers(G, '0');
    chooseNextCombatLifeTrigger(G, '1', {
      batchId: window.id,
      groupId: window.unresolvedGroups[0].id,
    });

    expect(resolveCombatTriggers(G, '1')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'orderTriggers',
      playerId: '1',
    });
    expect(G.lifeTriggerWindows[0].unresolvedGroups.map((group) => group.sourceCardId)).toEqual([
      'life-b',
      'life-c',
    ]);
    expect(G.playerTwoField.hand.map((card) => card.gameCardId)).toEqual(['draw-1']);
  });

  it('keeps multiple abilities from one life card together in printed order', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'life-a' });
    G.resolution = [source];
    G.playerTwoField.hand = [];
    G.playerTwoField.deck = [
      createTestCard({ gameCardId: 'draw-2' }),
      createTestCard({ gameCardId: 'draw-1' }),
    ];
    G.triggerBuffer = [
      pendingLifeTrigger(source.gameCardId, 'printed-first', [{ type: 'draw', count: 1 }]),
      pendingLifeTrigger(source.gameCardId, 'printed-second', [{ type: 'draw', count: 1 }]),
    ];

    captureCombatLifeTriggerWindow(G, '1', [source.gameCardId]);

    expect(G.lifeTriggerWindows[0].unresolvedGroups).toHaveLength(1);
    expect(
      G.lifeTriggerWindows[0].unresolvedGroups[0].abilities.map((pending) => pending.ability.id),
    ).toEqual(['printed-first', 'printed-second']);
    expect(resolveCombatTriggers(G, '0')).toMatchObject({ status: 'COMPLETE' });
    expect(G.playerTwoField.hand.map((card) => card.gameCardId)).toEqual(['draw-1', 'draw-2']);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual(['life-a']);
  });

  it('rejects a life selection from the wrong owner or a stale group identity', () => {
    const G = setupWindow(['life-a', 'life-b']);
    const window = G.lifeTriggerWindows[0];

    expect(
      chooseNextCombatLifeTrigger(G, '0', {
        batchId: window.id,
        groupId: window.unresolvedGroups[0].id,
      }),
    ).toBe(INVALID_MOVE);
    expect(
      chooseNextCombatLifeTrigger(G, '1', {
        batchId: 'stale-window',
        groupId: window.unresolvedGroups[0].id,
      }),
    ).toBe(INVALID_MOVE);
  });

  it('defers zero-life game end until the authoritative window is empty', () => {
    const G = setupWindow(['life-a', 'life-b']);
    G.playerField.life = [createTestCard({ gameCardId: 'remaining-life' })];
    G.playerTwoField.life = [];

    expect(getGameEndState(G, ['0', '1'])).toBe(false);
  });

  it.each([false, true])(
    'flushes lethal triggers once no Final remains (had Final: %s)',
    (hasFinal) => {
      const G = setupWindow(['draw-life', 'other-life']);
      G.playerField.life = [createTestCard({ gameCardId: 'attacker-life' })];
      G.playerTwoField.life = [];
      Object.assign(G.combatState, {
        attackerId: '0',
        targetedPlayer: '1',
        phase: 'RESOLVING_LIFE_TRIGGERS',
      });

      if (hasFinal) {
        const window = G.lifeTriggerWindows[0];
        const final = window.unresolvedGroups[1];
        final.abilities[0].ability = {
          ...final.abilities[0].ability,
          triggerType: 'final',
          optional: true,
          actions: [{ type: 'draw', destinationZone: 'life', count: 1 }],
        };
        expect(resolveCombatTriggers(G, '0')).toMatchObject({
          status: 'WAITING_FOR_INPUT',
          stage: 'orderTriggers',
        });
        chooseNextCombatLifeTrigger(G, '1', { batchId: window.id, groupId: final.id });
        expect(resolveCombatTriggers(G, '1')).toMatchObject({
          status: 'WAITING_FOR_INPUT',
          stage: 'resolveAbilities',
        });
        abilityOrchestration.skipAbility(G, '1', G.activeResolution?.resolutionDecision);
      }

      expect(resolveCombatTriggers(G, '1')).toMatchObject({ status: 'COMPLETE' });
      expect(getGameEndState(G, ['0', '1'])).toEqual({ winner: '0', reason: 'lifeDepleted' });
      expect(G.lifeTriggerWindows).toEqual([]);
      expect(G.triggerBuffer).toEqual([]);
      expect(G.pendingAbilities).toEqual([]);
      expect(G.activeResolution).toBeUndefined();
      expect(G.resolution).toEqual([]);
      expect(G.playerTwoField.hand).toEqual([]);
      expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual(
        expect.arrayContaining(['draw-life', 'other-life']),
      );
    },
  );

  it('treats a declined optional life trigger as complete and does not reoffer it', () => {
    const G = setupWindow(['life-optional', 'life-remainder']);
    const window = G.lifeTriggerWindows[0];
    window.unresolvedGroups[0].abilities[0].ability.optional = true;

    expect(resolveCombatTriggers(G, '0')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'orderTriggers',
      playerId: '1',
    });
    chooseNextCombatLifeTrigger(G, '1', {
      batchId: window.id,
      groupId: window.unresolvedGroups[0].id,
    });
    expect(resolveCombatTriggers(G, '1')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
      playerId: '1',
    });

    abilityOrchestration.skipAbility(G, '1', G.activeResolution?.resolutionDecision);
    expect(resolveCombatTriggers(G, '1')).toMatchObject({ status: 'COMPLETE' });
    expect(G.lifeTriggerWindows).toEqual([]);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual([
      'life-optional',
      'life-remainder',
    ]);
  });

  it('drains generic active-player and non-active-player observers before offering life groups', () => {
    const G = setupWindow(['life-a', 'life-b']);
    const activeObserver = createTestCard({ gameCardId: 'active-observer' });
    const nonActiveObserver = createTestCard({ gameCardId: 'non-active-observer' });
    G.playerField.frontLine = [activeObserver];
    G.playerTwoField.frontLine = [nonActiveObserver];
    G.triggerBuffer = [
      {
        playerId: '0',
        sourceCardId: activeObserver.gameCardId,
        ability: {
          id: 'active-observer-trigger',
          timing: 'onSidelined',
          optional: true,
          actions: [],
        },
        context: { playerId: '0', turnPlayerId: '0' },
      },
      {
        playerId: '1',
        sourceCardId: nonActiveObserver.gameCardId,
        ability: {
          id: 'non-active-observer-trigger',
          timing: 'onSidelined',
          optional: true,
          actions: [],
        },
        context: { playerId: '1', turnPlayerId: '0' },
      },
    ];

    expect(resolveCombatTriggers(G, '0')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
      playerId: '0',
    });
    expect(G.activeResolution?.sourceCardId).toBe(activeObserver.gameCardId);

    abilityOrchestration.skipAbility(G, '0', G.activeResolution?.resolutionDecision);
    expect(G.activeResolution?.sourceCardId).toBe(nonActiveObserver.gameCardId);
    abilityOrchestration.skipAbility(G, '1', G.activeResolution?.resolutionDecision);

    expect(G.triggerBuffer).toEqual([]);
    expect(resolveCombatTriggers(G, '0')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'orderTriggers',
      playerId: '1',
    });
  });

  it('revalidates replacement providers for a persisted, buffered Life Trigger', () => {
    let G = createTestGameState();
    const drawAbility: CardAbility = {
      id: 'draw-trigger',
      timing: 'onTrigger',
      triggerType: 'draw',
      description: 'Draw a card.',
      actions: [{ type: 'draw', count: 1 }],
    };
    const source = createTestCard({
      gameCardId: 'draw-life',
      abilities: [drawAbility],
    });
    const provider = createTestCard({
      gameCardId: 'fixtureCR-provider',
      abilities: [
        {
          id: 'fixtureCR-convert',
          timing: 'duringOpponentsTurn',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'specialTriggerHandRedirect',
              triggerSubstitution: {
                from: ['draw'],
                to: 'get',
                replacementAbility: {
                  actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'hand' }],
                },
              },
            },
          ],
        },
      ],
    });
    G.combatState.attackerId = '0';
    G.resolution = [source];
    G.playerTwoField.frontLine = [provider];
    G.playerTwoField.hand = [];
    G.playerTwoField.deck = [createTestCard({ gameCardId: 'draw-result' })];

    const captured = applyAbilityReplacements(G, source, drawAbility, '1', 'onTrigger');
    expect(captured.ability.choices?.map((choice) => choice.id)).toEqual([
      'continue-trigger',
      'substitute-trigger-fixtureCR-provider',
    ]);
    G.triggerBuffer = [
      {
        playerId: '1',
        sourceCardId: source.gameCardId,
        ability: captured.ability,
        context: { playerId: '1', turnPlayerId: '0', sourceCardId: source.gameCardId },
        defaultDestinationZone: 'sidelined',
      },
    ];
    captureCombatLifeTriggerWindow(G, '1', [source.gameCardId]);
    G = JSON.parse(JSON.stringify(G)) as typeof G;

    // Earlier nested trigger work removed the provider before this stored
    // trigger became current.
    G.playerTwoField.frontLine = [];

    expect(resolveCombatTriggers(G, '1')).toMatchObject({ stage: 'resolveAbilities' });
    expect(
      abilityOrchestration.resolveNextAbility(G, '1', G.activeResolution?.resolutionDecision),
    ).toMatchObject({ status: 'COMPLETE' });
    expect(G.activeResolution).toBeUndefined();
    expect(G.playerTwoField.hand.map((card) => card.gameCardId)).toEqual(['draw-result']);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual(['draw-life']);
  });
});

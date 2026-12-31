import { embeddedTestCard } from '../test/factories';
import { moveCard } from '../movement/movement';
import { handleIteratingActions } from '../effectResolver/logic/pendingAbility/phases/iterateActions';
import { handleAbilityActivation } from '../effectResolver/logic/triggerAbility/handleAbilityActivation';
import { executeActions } from '../effectResolver/execute';
import { resolvePendingAbilityQueue } from '../effectResolver/logic/pendingAbility/resolvePendingAbilityQueue';
import { replaceFieldCard } from '../effectResolver/logic/abilityMoves/placementOrchestration';
import { expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { switchStateHandler } from './switchState';
import { modifyBPHandler } from './modifyBP';
import { resolveDynamicBp } from '../effectResolver/queries/resolveDynamicBp';
import { resolveDynamicCount } from '../effectResolver/queries/resolveDynamicCount';
import {
  acceptMoveReplacement,
  declineMoveReplacement,
} from '../effectResolver/logic/abilityMoves/moveReplacement';
import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import type { SwitchStateAction, CardAbility } from '@core-types';

it('saves the BP only for cards actually switched from active to resting', () => {
  const G = createTestGameState();
  G.activeResolution = { playerId: '0', sourceCardId: 'source' };
  G.playerField.frontLine = [
    createTestCard({ gameCardId: 'a', power: 3000, restForDuration: 0 }),
    createTestCard({ gameCardId: 'b', power: 1000, restForDuration: 1 }),
  ];
  const action: SwitchStateAction = {
    type: 'switchState',
    state: 'resting',
    target: 'choice',
    chosenTargets: ['a', 'b'],
    saveRestedAs: 'rested',
  };
  const cap = () => resolveDynamicBp(G, '0', { source: 'savedResultBpSum', resultKey: 'rested' });
  expect(switchStateHandler(G, action, 'source', '0', 0)).toBe(1);
  embeddedTestCard(G.playerField.frontLine[0]).power = 5000;
  expect(cap()).toBe(3000);
  expect(switchStateHandler(G, action, 'source', '0', 0)).toBe(0);
  expect(cap()).toBe(0);
});
it('counts only matching attachments on the departing source when explicitly requested', () => {
  const G = createTestGameState();
  G.activeResolution = {
    playerId: '0',
    sourceCardId: 'host',
    context: {
      playerId: '0',
      triggeringCardId: 'host',
      triggeringCardPreviousState: {
        cardsUnder: [
          createTestCard({ visibility: 'private' }),
          createTestCard({ visibility: 'public' }),
        ],
      },
    },
  };
  const base = {
    source: 'cardsUnderCount',
    baseValue: 0,
    perCount: 1,
    restrictions: { visibility: 'private' },
  } as const;
  const config = { ...base, checkProperty: 'triggeringCardPreviousState' } as const;
  expect(resolveDynamicCount(G, '0', base, 'host')).toBe(0);
  expect(resolveDynamicCount(G, '0', config, 'host')).toBe(1);
  expect(resolveDynamicCount(G, '0', config, 'other')).toBe(0);
});
const ability: CardAbility = {
  id: 'replace',
  timing: 'continuous',
  actions: [
    {
      type: 'replacementEffect',
      effectType: 'moveToEnergyInstead',
      optional: true,
      departureCauses: ['opponentAbility'],
    },
  ],
};
it('resumes a multi-target reduction once, skipping the accepting target and applying the decline', () => {
  const G = createTestGameState();
  const cards = ['a', 'b', 'c'].map((gameCardId) =>
    createTestCard({ gameCardId, power: 4000, abilities: gameCardId === 'c' ? [] : [ability] }),
  );
  const [first, second, third] = cards;
  G.playerTwoField.frontLine = cards;
  G.activeResolution = { playerId: '0', sourceCardId: 'source', actionIndex: 0 };
  const result = modifyBPHandler(
    G,
    { type: 'modifyBP', target: 'opponentChoice', amount: -1000, chosenTargets: ['a', 'b', 'c'] },
    'source',
    '0',
    0,
  );
  expect(result).toMatchObject({ stage: 'pickMoveReplacement', playerId: '1' });
  const token = G.activeResolution.resolutionDecision;
  expect(acceptMoveReplacement(G, '1', 'a', token)).toMatchObject({ stage: 'pickMoveReplacement' });
  expect(G.activeResolution.pendingMoveReplacement?.originalMove.cardId).toBe('b');
  expect(G.activeResolution.resolutionDecision).not.toEqual(token);
  expect(declineMoveReplacement(G, '1', G.activeResolution.resolutionDecision)).toMatchObject({
    status: 'COMPLETE',
  });
  expect(G.playerTwoField.energyLine.map((c) => c.gameCardId)).toContain('a');
  expect([first, second, third].map((c) => resolvedBpDelta(G, c))).toEqual([0, -1000, -1000]);
  expect(G.turnHistory.events.filter((e) => e.type === 'bpDecreased')).toHaveLength(2);
});

it.each(['own', 'energy', 'positive', 'suppressed'] as const)(
  'does not offer the energy replacement for %s',
  (kind) => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'target',
      power: 4000,
      abilities: [ability],
      abilitiesSuppressed: kind === 'suppressed',
    });
    const owner = kind === 'own' ? G.playerField : G.playerTwoField;
    owner[kind === 'energy' ? 'energyLine' : 'frontLine'] = [card];
    G.activeResolution = { playerId: '0', sourceCardId: 'source', actionIndex: 0 };
    const amount = kind === 'positive' ? 1000 : -1000;
    expect(
      modifyBPHandler(
        G,
        { type: 'modifyBP', target: 'choice', amount, chosenTargets: ['target'] },
        'source',
        '0',
        0,
      ),
    ).toBe(1);
    expect(G.activeResolution.pendingMoveReplacement).toBeUndefined();
    expect(resolvedBpDelta(G, card)).toBe(amount);
  },
);

it.each(['conditional', 'dynamic'] as const)(
  'queues an automatic %s reduction before applying BP',
  (mode) => {
    const G = createTestGameState({ activeResolution: undefined });
    const source = createTestCard({ gameCardId: 'source' });
    const target = createTestCard({ gameCardId: 'target', power: 4000, abilities: [ability] });
    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [target];
    const effect: CardAbility = {
      id: 'reduce',
      timing: 'onPlayed',
      actions: [
        {
          type: 'modifyBP',
          target: 'opponentFrontLine',
          amount: 0,
          ...(mode === 'conditional'
            ? { conditionalValue: [{ value: -1000 }] }
            : { dynamicCount: { source: 'handCount', baseValue: -1000, perCount: 0 } }),
        },
      ],
    };
    handleAbilityActivation(
      G,
      source,
      effect,
      '0',
      'onPlayed',
      { playerId: '0' },
      { executeActions },
    );
    expect(resolvePendingAbilityQueue(G, '0')).toMatchObject({
      stage: 'pickMoveReplacement',
      playerId: '1',
    });
    expect(resolvedBpDelta(G, target)).toBe(0);
    acceptMoveReplacement(G, '1', 'target', G.activeResolution?.resolutionDecision);
    expect(G.playerTwoField.energyLine.map((c) => c.gameCardId)).toContain('target');
  },
);
it('clears the previous rest when the selected group fails its minimum', () => {
  const G = createTestGameState();
  G.activeResolution = {
    playerId: '0',
    sourceCardId: 'source',
    savedActionResults: { rested: ['old'] },
    savedActionResultBps: { rested: { old: 4000 } },
  };
  const action: SwitchStateAction = {
    type: 'switchState',
    target: 'choice',
    state: 'resting',
    saveRestedAs: 'rested',
    restrictions: { selectionStatSumMin: { stat: 'currentBp', value: 5000 } },
    chosenTargets: [],
  };
  expect(switchStateHandler(G, action, 'source', '0', 0)).toBe(0);
  expect(G.activeResolution.savedActionResults?.rested).toEqual([]);
  expect(G.activeResolution.savedActionResultBps?.rested).toEqual({});
});
it.each(['reduction', 'sideline'])(
  'resumes the original %s without displacing the card required for entry',
  (kind) => {
    const G = createTestGameState();
    G.playerTwoField.energyLine = ['gate', 'b', 'c', 'd'].map((name) =>
      createTestCard({ name, gameCardId: name }),
    );
    G.playerTwoField.frontLine = [
      createTestCard({
        gameCardId: 'target',
        power: 4000,
        abilities: [ability],
        playRestrictions: [
          {
            zone: 'energyLine',
            appliesToEffectMovement: true,
            conditions: [
              {
                type: 'cardExists',
                restrictions: { name: 'gate', zones: ['energyLine'], targetField: 'self' },
              },
            ],
          },
        ],
      }),
    ];
    G.activeResolution = { playerId: '0', sourceCardId: 'source', actionIndex: 0 };
    const result =
      kind === 'sideline'
        ? moveCard(G, 'target', 'sidelined', 'source', undefined, {
            category: 'ability',
            sourcePlayerId: '0',
            sourceCardId: 'source',
          })
        : modifyBPHandler(
            G,
            { type: 'modifyBP', target: 'opponentFrontLine', amount: -1000 },
            'source',
            '0',
            0,
          );
    expect(result).toMatchObject({ stage: 'pickMoveReplacement' });
    expect(
      acceptMoveReplacement(G, '1', 'target', G.activeResolution.resolutionDecision),
    ).toMatchObject({ stage: 'pickFieldReplacement' });
    expect(replaceFieldCard(G, 'gate', G.pendingPlayCard?.resolutionDecision)).toMatchObject({
      status: 'COMPLETE',
    });
    expect(G.playerTwoField.energyLine.map((c) => c.gameCardId)).toEqual(['gate', 'b', 'c', 'd']);
    expect(G.playerTwoField.removal).toHaveLength(0);
    if (kind === 'sideline')
      expect(G.playerTwoField.sidelined.map((c) => c.gameCardId)).toEqual(['target']);
    else expect(resolvedBpDelta(G, G.playerTwoField.frontLine[0])).toBe(-1000);
    expect(G.pendingPlayCard).toBeUndefined();
  },
);

it('clears a reused rest result before the next prompt when no target qualifies', () => {
  const G = createTestGameState();
  G.playerField.frontLine = [createTestCard({ gameCardId: 'source', restForDuration: 0 })];
  const effect: CardAbility = {
    id: 'rest',
    timing: 'onPlayed',
    actions: [
      {
        type: 'switchState',
        target: 'choice',
        state: 'resting',
        saveRestedAs: 'rested',
        restrictions: { zones: ['frontLine'], name: 'missing', minSelection: 1 },
      },
      {
        type: 'switchState',
        target: 'choice',
        state: 'resting',
        restrictions: { zones: ['frontLine'], minSelection: 0, maxSelection: 1 },
      },
    ],
  };
  const pending = { ability: effect, playerId: '0', sourceCardId: 'source' };
  G.pendingAbilities = [pending];
  G.activeResolution = {
    ...pending,
    pendingActions: effect.actions,
    actionIndex: 0,
    phase: 'ITERATING_ACTIONS',
    savedActionResults: { rested: ['old'] },
    savedActionResultBps: { rested: { old: 4000 } },
  };
  expect(handleIteratingActions(G, pending, '0', 0)).toMatchObject({ stage: 'pickAbilityTarget' });
  expect(G.activeResolution.actionIndex).toBe(1);
  expect(G.activeResolution.savedActionResults?.rested).toEqual([]);
  expect(G.activeResolution.savedActionResultBps?.rested).toEqual({});
});

function automaticEffect(actions: CardAbility['actions'], extraTarget = false, fullLine = false) {
  const G = createTestGameState({ activeResolution: undefined });
  const source = createTestCard({ gameCardId: 'host', power: 4000 });
  G.playerField.frontLine = [source];
  G.playerField.deck = [
    createTestCard({ gameCardId: 'reward' }),
    createTestCard({ gameCardId: 'next' }),
  ];
  G.playerTwoField.frontLine = [
    createTestCard({ gameCardId: 'target', power: 4000, abilities: [ability] }),
  ];
  if (extraTarget)
    G.playerTwoField.frontLine.push(createTestCard({ gameCardId: 'other', power: 4000 }));
  if (fullLine)
    G.playerTwoField.energyLine = ['a', 'b', 'c', 'd'].map((gameCardId) =>
      createTestCard({ gameCardId, power: 4000 }),
    );
  return {
    G,
    source,
    start() {
      handleAbilityActivation(
        G,
        source,
        { id: 'auto', timing: 'onPlayed', actions },
        '0',
        'onPlayed',
        { playerId: '0' },
        { executeActions },
      );
      expect(resolvePendingAbilityQueue(G, '0')).toMatchObject({
        stage: 'pickMoveReplacement',
        playerId: '1',
      });
    },
  };
}
it.each([false, true])(
  'dispatches the surviving reduction before play resumes (accept = %s)',
  (accept) => {
    const { G, source, start } = automaticEffect(
      [{ type: 'modifyBP', target: 'opponentFrontLine', amount: -1000 }],
      accept,
    );
    source.abilities = [
      {
        id: 'observe',
        timing: 'bpDecreased',
        conditions: [{ type: 'isNotSource' }],
        actions: [{ type: 'draw', count: 1 }],
      },
    ];
    const before = G.playerField.hand.length;
    start();
    const decision = G.activeResolution?.resolutionDecision;
    const result = accept
      ? acceptMoveReplacement(G, '1', 'target', decision)
      : declineMoveReplacement(G, '1', decision);
    expect(result).toMatchObject({ status: 'COMPLETE' });
    expect(G.playerField.hand).toHaveLength(before + 1);
    executeActions(G, [], 'host', '0', 0);
    expect(G.playerField.hand).toHaveLength(before + 1);
  },
);
it('excludes displaced characters from resumed area reductions and the action count', () => {
  const { G, start } = automaticEffect(
    [
      {
        type: 'modifyBP',
        target: 'opponentAll',
        amount: -1000,
        restrictions: { zones: ['frontLine', 'energyLine'], targetField: 'opponent' },
      },
      { type: 'draw', count: 1, executeIfCount: { operator: '==', value: 4 } },
    ],
    true,
    true,
  );
  const before = G.playerField.hand.length;
  start();
  expect(
    acceptMoveReplacement(G, '1', 'target', G.activeResolution?.resolutionDecision),
  ).toMatchObject({ stage: 'pickFieldReplacement' });
  expect(replaceFieldCard(G, 'a', G.pendingPlayCard?.resolutionDecision)).toMatchObject({
    status: 'COMPLETE',
  });
  const removed = G.playerTwoField.removal.find((c) => c.gameCardId === 'a')!;
  expect(removed).toBeDefined();
  expect(resolvedBpDelta(G, removed)).toBe(0);
  const events = G.turnHistory.events.filter((e) => e.type === 'bpDecreased');
  expect(events.map((e) => e.cardId).sort()).toEqual(['b', 'c', 'd', 'other']);
  expect(G.playerField.hand).toHaveLength(before + 1);
});
it.each([false, true])(
  'offers replacement before an automatic attachment (accept = %s)',
  (accept) => {
    const { G, start } = automaticEffect([
      { type: 'moveToZone', target: 'opponentFrontLine', destinationZone: 'under' },
    ]);
    start();
    expect(G.playerTwoField.frontLine[0]?.gameCardId).toBe('target');
    const decision = G.activeResolution?.resolutionDecision;
    if (accept) acceptMoveReplacement(G, '1', 'target', decision);
    else declineMoveReplacement(G, '1', decision);
    expect(G.playerField.frontLine[0].cardsUnder?.map((c) => c.gameCardId) ?? []).toEqual(
      accept ? [] : ['target'],
    );
    expect(G.playerTwoField.energyLine.map((c) => c.gameCardId)).toEqual(accept ? ['target'] : []);
  },
);

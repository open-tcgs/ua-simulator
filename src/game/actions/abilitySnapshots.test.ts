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
  G.playerField.frontLine[0].power = 5000;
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

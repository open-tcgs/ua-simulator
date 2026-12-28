import { describe, it, expect, vi } from 'vitest';
import { Card, Stage, getActiveResolutionDecisionToken } from '@core-types';
import { INVALID_MOVE } from 'boardgame.io/core';
import {
  createTestCard,
  createTestGameState,
  createTestCtx,
  createTestEvents,
} from '../test/factories';
import { triggerAbilities, resolvePendingAbilityQueue } from '../effectResolver';
import { handleResolutionResult } from '../stages/ability.utils';
import { canSkipPendingAbility } from './logic/abilityMoves/abilityInputHandlers';
import { orchestration } from '../moves/ability';
import { swapHandler } from '../actions/swap';
import { CanonicalEffectActionSchema } from '../../types/actions/schemas';

type Board = { front?: Partial<Card>[]; energy?: Partial<Card>[] };
type G = ReturnType<typeof createTestGameState>;

function liliAbility(optional = true, withRelation = true) {
  return {
    id: 'TKN/1-053-onAttack',
    timing: 'onAttack' as const,
    optional,
    description:
      'You may choose one other character on your front line and one character on your energy line. If the chosen characters have the same card name, swap their positions.',
    actions: [
      {
        type: 'swap' as const,
        target: 'choice' as const,
        targetGroups: [
          {
            count: 1,
            restrictions: {
              targetField: 'self' as const,
              type: 'character' as const,
              zones: ['frontLine' as const],
              excludeSource: true,
            },
          },
          {
            count: 1,
            restrictions: {
              targetField: 'self' as const,
              type: 'character' as const,
              zones: ['energyLine' as const],
            },
          },
        ],
        ...(withRelation
          ? {
              selectionRelation: {
                type: 'sharedAttribute' as const,
                attribute: 'name' as const,
              },
            }
          : {}),
      },
    ],
  };
}

function setup(board: Board, options: { optional?: boolean; withRelation?: boolean } = {}) {
  const G = createTestGameState();
  const events = createTestEvents();
  const originalSetStage = events.setStage;
  events.setStage = vi.fn((stage: string) => {
    G.stage = stage as Stage;
    originalSetStage(stage);
  });
  const ctx = createTestCtx({ currentPlayer: '0', playOrder: ['0', '1'] });
  const lili = createTestCard({
    gameCardId: 'lili',
    name: 'LILI',
    abilities: [liliAbility(options.optional ?? true, options.withRelation ?? true)],
  });
  G.playerField.frontLine = [
    lili,
    ...(board.front ?? []).map((card) => createTestCard({ type: 'character', ...card })),
  ];
  G.playerField.energyLine = (board.energy ?? []).map((card) =>
    createTestCard({ type: 'character', ...card }),
  );
  G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'opp-front' })];
  triggerAbilities(G, 'onAttack', { playerId: '0', sourceCardId: 'lili' });
  const res = resolvePendingAbilityQueue(G, '0');
  handleResolutionResult({ G, events, ctx, result: res });
  return { G, events, ctx };
}

const ids = (cards: Card[]) => cards.map((card) => card.gameCardId);
const token = (G: G) => getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? '');
const pick = (G: G, id: string) => orchestration.pickAbilityTarget(G, id, token(G));
const skip = (G: G) => orchestration.skipAbility(G, '0', token(G));

function confirm(setupResult: ReturnType<typeof setup>) {
  const { G, events, ctx } = setupResult;
  const result = orchestration.confirmAbilityTargets(G, '0', token(G));
  if (result !== INVALID_MOVE && typeof result === 'object') {
    handleResolutionResult({ G, events, ctx, result });
  }
  return result;
}

describe('TKN/1-053 LILI grouped swap with same-name selection relation', () => {
  it('accepts the authored swap selectionRelation in the action schema', () => {
    const [action] = liliAbility().actions;
    expect(CanonicalEffectActionSchema.safeParse(action).success).toBe(true);
    expect(
      CanonicalEffectActionSchema.safeParse({
        ...action,
        selectionRelation: { type: 'sharedAttribute', attribute: 'baseBp' },
      }).success,
    ).toBe(false);
  });

  it('swaps a front-line <LILI> with an energy-line <LILI>', () => {
    const s = setup({
      front: [{ gameCardId: 'lili-a', name: 'LILI' }],
      energy: [{ gameCardId: 'lili-b', name: 'LILI' }],
    });
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'lili')).toBe(INVALID_MOVE);
    expect(pick(G, 'lili-a')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'lili-b')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-b']);
    expect(ids(G.playerField.energyLine)).toEqual(['lili-a']);
    expect(G.pendingAbilities).toHaveLength(0);
    expect(G.stage).not.toBe('pickAbilityTarget');
  });

  it('treats cards sharing an alias name as the same card name', () => {
    const s = setup({
      front: [{ gameCardId: 'devil', name: 'DEVIL JIN', aliases: ['JIN KAZAMA'] }],
      energy: [{ gameCardId: 'jin', name: 'JIN KAZAMA' }],
    });
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'devil')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'jin')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'jin']);
    expect(ids(G.playerField.energyLine)).toEqual(['devil']);
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('rejects an energy-line character with a different name and resolves without a swap', () => {
    const { G } = setup({
      front: [{ gameCardId: 'lili-a', name: 'LILI' }],
      energy: [
        { gameCardId: 'lili-b', name: 'LILI' },
        { gameCardId: 'asuka', name: 'ASUKA KAZAMA' },
      ],
    });
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'lili-a')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'asuka')).toBe(INVALID_MOVE);
    expect(G.activeResolution?.targets ?? []).toEqual(['lili-a']);
    expect(canSkipPendingAbility(G)).toBe(true);
    expect(skip(G)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-a']);
    expect(ids(G.playerField.energyLine)).toEqual(['lili-b', 'asuka']);
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('does not prompt when no same-name pair exists across the two lines', () => {
    const { G } = setup({
      front: [{ gameCardId: 'lili-a', name: 'LILI' }],
      energy: [{ gameCardId: 'asuka', name: 'ASUKA KAZAMA' }],
    });
    expect(G.stage).not.toBe('pickAbilityTarget');
    expect(G.pendingAbilities).toHaveLength(0);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-a']);
    expect(ids(G.playerField.energyLine)).toEqual(['asuka']);
  });

  it('does not treat two same-name characters on the same line as a pair', () => {
    const { G } = setup({
      front: [
        { gameCardId: 'lili-a', name: 'LILI' },
        { gameCardId: 'lili-c', name: 'LILI' },
      ],
      energy: [{ gameCardId: 'asuka', name: 'ASUKA KAZAMA' }],
    });
    expect(G.stage).not.toBe('pickAbilityTarget');
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('resolves with no swap when the optional swap is declined', () => {
    const { G, events, ctx } = setup({
      front: [{ gameCardId: 'lili-a', name: 'LILI' }],
      energy: [{ gameCardId: 'lili-b', name: 'LILI' }],
    });
    expect(G.stage).toBe('pickAbilityTarget');
    expect(canSkipPendingAbility(G)).toBe(true);
    const result = skip(G);
    expect(result).not.toBe(INVALID_MOVE);
    if (result !== INVALID_MOVE && typeof result === 'object') {
      handleResolutionResult({ G, events, ctx, result });
    }
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-a']);
    expect(ids(G.playerField.energyLine)).toEqual(['lili-b']);
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('rejects confirming only one of the two grouped picks', () => {
    const s = setup({
      front: [{ gameCardId: 'lili-a', name: 'LILI' }],
      energy: [{ gameCardId: 'lili-b', name: 'LILI' }],
    });
    const { G } = s;
    expect(pick(G, 'lili-a')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-a']);
    expect(ids(G.playerField.energyLine)).toEqual(['lili-b']);
  });

  it('does not swap a mismatched pair at execution even if it was confirmed', () => {
    const G = createTestGameState();
    const front = createTestCard({ gameCardId: 'lili-a', name: 'LILI' });
    const energy = createTestCard({ gameCardId: 'asuka', name: 'ASUKA KAZAMA' });
    G.playerField.frontLine = [front];
    G.playerField.energyLine = [energy];
    expect(
      swapHandler(
        G,
        {
          type: 'swap',
          target: 'choice',
          chosenTargets: ['lili-a', 'asuka'],
          selectionRelation: { type: 'sharedAttribute', attribute: 'name' },
        },
        'lili',
        '0',
        0,
      ),
    ).toBe(0);
    expect(ids(G.playerField.frontLine)).toEqual(['lili-a']);
    expect(ids(G.playerField.energyLine)).toEqual(['asuka']);
  });

  it('keeps an existing grouped swap without a relation unchanged', () => {
    const s = setup(
      {
        front: [{ gameCardId: 'lili-a', name: 'LILI' }],
        energy: [{ gameCardId: 'asuka', name: 'ASUKA KAZAMA' }],
      },
      { withRelation: false },
    );
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'lili-a')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'asuka')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'asuka']);
    expect(ids(G.playerField.energyLine)).toEqual(['lili-a']);
  });
});

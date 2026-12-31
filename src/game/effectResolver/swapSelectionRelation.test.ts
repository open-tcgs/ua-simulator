import { createNativeInstance } from '../../types/card/nativeInstance';
import { withCardDefinitions } from '../selectors/cardDefinitionResolver';
import { matchesSelectionRelation } from './queries/selectionRelation';
import { describe, it, expect, vi } from 'vitest';
import { Card, type CardInstance, Stage, getActiveResolutionDecisionToken } from '@core-types';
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
import type { SwapAction } from '../../types/actions/swap';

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

function setupWithAction(
  board: Board,
  action: SwapAction,
  options: { optional?: boolean; sourceCard?: Partial<Card> } = {},
) {
  const G = createTestGameState();
  const events = createTestEvents();
  const originalSetStage = events.setStage;
  events.setStage = vi.fn((stage: string) => {
    G.stage = stage as Stage;
    originalSetStage(stage);
  });
  const ctx = createTestCtx({ currentPlayer: '0', playOrder: ['0', '1'] });
  const source = createTestCard({
    gameCardId: 'lili',
    name: 'LILI',
    ...options.sourceCard,
    abilities: [
      {
        id: 'swap-relation-onAttack',
        timing: 'onAttack' as const,
        optional: options.optional ?? true,
        actions: [action],
      },
    ],
  });
  G.playerField.frontLine = [
    source,
    ...(board.front ?? []).map((card) => createTestCard({ type: 'character', ...card })),
  ];
  G.playerField.energyLine = (board.energy ?? []).map((card) =>
    createTestCard({ type: 'character', ...card }),
  );
  G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'opp-front' })];
  triggerAbilities(G, 'onAttack', { playerId: '0', sourceCardId: source.gameCardId });
  const res = resolvePendingAbilityQueue(G, '0');
  handleResolutionResult({ G, events, ctx, result: res });
  return { G, events, ctx };
}

function setup(board: Board, options: { optional?: boolean; withRelation?: boolean } = {}) {
  const ability = liliAbility(options.optional ?? true, options.withRelation ?? true);
  return setupWithAction(board, ability.actions[0] as SwapAction, {
    optional: options.optional ?? true,
  });
}

const ids = (cards: CardInstance[]) => cards.map((card) => card.gameCardId);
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

describe('swap with same-name selectionRelation (resolution-time condition)', () => {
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

  it('swaps a matching front-line <LILI> with an energy-line <LILI>', () => {
    const s = setup({
      front: [{ gameCardId: 'lili-a', name: 'LILI' }],
      energy: [{ gameCardId: 'lili-b', name: 'LILI' }],
    });
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'lili-a')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'lili-b')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(G.stage).not.toBe('pickAbilityTarget');
    expect(G.activeResolution).toBeUndefined();
    expect(G.pendingAbilities).toHaveLength(0);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-b']);
    expect(ids(G.playerField.energyLine)).toEqual(['lili-a']);
  });

  it('allows picking and confirming a mismatched pair even when a matching pair exists, and does not swap', () => {
    const s = setup({
      front: [{ gameCardId: 'lili-a', name: 'LILI' }],
      energy: [
        { gameCardId: 'asuka', name: 'ASUKA KAZAMA' },
        { gameCardId: 'lili-b', name: 'LILI' },
      ],
    });
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'lili-a')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'asuka')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(G.stage).not.toBe('pickAbilityTarget');
    expect(G.activeResolution).toBeUndefined();
    expect(G.pendingAbilities).toHaveLength(0);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-a']);
    expect(ids(G.playerField.energyLine)).toEqual(['asuka', 'lili-b']);
  });

  it('still opens the prompt when no matching pair exists, lets the player choose and confirm with no swap', () => {
    const s = setup({
      front: [{ gameCardId: 'lili-a', name: 'LILI' }],
      energy: [{ gameCardId: 'asuka', name: 'ASUKA KAZAMA' }],
    });
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'lili-a')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'asuka')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(G.stage).not.toBe('pickAbilityTarget');
    expect(G.activeResolution).toBeUndefined();
    expect(G.pendingAbilities).toHaveLength(0);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-a']);
    expect(ids(G.playerField.energyLine)).toEqual(['asuka']);
  });

  it('allows declining the optional prompt when no matching pair exists', () => {
    const s = setup({
      front: [{ gameCardId: 'lili-a', name: 'LILI' }],
      energy: [{ gameCardId: 'asuka', name: 'ASUKA KAZAMA' }],
    });
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(canSkipPendingAbility(G)).toBe(true);
    expect(skip(G)).not.toBe(INVALID_MOVE);
    expect(G.activeResolution).toBeUndefined();
    expect(G.pendingAbilities).toHaveLength(0);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-a']);
    expect(ids(G.playerField.energyLine)).toEqual(['asuka']);
  });

  it('supports grouped swap without selectionRelation across lines', () => {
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

  it('handles single-partner (implicit source) swap: accepts mismatched partner without swapping, swaps matched partner', () => {
    const singlePartnerAction: SwapAction = {
      type: 'swap',
      target: 'choice',
      restrictions: {
        targetField: 'self',
        type: 'character',
        zones: ['energyLine'],
        minSelection: 1,
        maxSelection: 1,
      },
      selectionRelation: { type: 'sharedAttribute', attribute: 'name' },
    };

    const mismatched = setupWithAction(
      {
        energy: [
          { gameCardId: 'asuka', name: 'ASUKA KAZAMA' },
          { gameCardId: 'lili-b', name: 'LILI' },
        ],
      },
      singlePartnerAction,
    );
    expect(mismatched.G.stage).toBe('pickAbilityTarget');
    expect(pick(mismatched.G, 'asuka')).not.toBe(INVALID_MOVE);
    expect(confirm(mismatched)).not.toBe(INVALID_MOVE);
    expect(mismatched.G.activeResolution).toBeUndefined();
    expect(ids(mismatched.G.playerField.frontLine)).toEqual(['lili']);
    expect(ids(mismatched.G.playerField.energyLine)).toEqual(['asuka', 'lili-b']);

    const matched = setupWithAction(
      {
        energy: [
          { gameCardId: 'asuka', name: 'ASUKA KAZAMA' },
          { gameCardId: 'lili-b', name: 'LILI' },
        ],
      },
      singlePartnerAction,
    );
    expect(matched.G.stage).toBe('pickAbilityTarget');
    expect(pick(matched.G, 'lili-b')).not.toBe(INVALID_MOVE);
    expect(confirm(matched)).not.toBe(INVALID_MOVE);
    expect(matched.G.activeResolution).toBeUndefined();
    expect(ids(matched.G.playerField.frontLine)).toEqual(['lili-b']);
    expect(ids(matched.G.playerField.energyLine)).toEqual(['asuka', 'lili']);
  });

  it('handles ungrouped two-target swap with selectionRelation at resolution time only', () => {
    const twoTargetAction: SwapAction = {
      type: 'swap',
      target: 'choice',
      restrictions: {
        targetField: 'self',
        type: 'character',
        zones: ['frontLine', 'energyLine'],
        excludeSource: true,
        minSelection: 2,
        maxSelection: 2,
      },
      selectionRelation: { type: 'sharedAttribute', attribute: 'name' },
    };

    const s = setupWithAction(
      {
        front: [{ gameCardId: 'lili-a', name: 'LILI' }],
        energy: [{ gameCardId: 'asuka', name: 'ASUKA KAZAMA' }],
      },
      twoTargetAction,
    );
    expect(s.G.stage).toBe('pickAbilityTarget');
    expect(pick(s.G, 'lili-a')).not.toBe(INVALID_MOVE);
    expect(pick(s.G, 'asuka')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(s.G.activeResolution).toBeUndefined();
    expect(ids(s.G.playerField.frontLine)).toEqual(['lili', 'lili-a']);
    expect(ids(s.G.playerField.energyLine)).toEqual(['asuka']);
  });

  it('matches a partner through treatedAsNames rule names', () => {
    const s = setup({
      front: [{ gameCardId: 'alias-rule', name: 'ALISA', treatedAsNames: ['LILI'] }],
      energy: [{ gameCardId: 'lili-b', name: 'LILI' }],
    });
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'alias-rule')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'lili-b')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-b']);
    expect(ids(G.playerField.energyLine)).toEqual(['alias-rule']);
  });

  it('counts plain lookup aliases (DEVIL JIN with alias JIN KAZAMA swaps with JIN KAZAMA)', () => {
    const s = setup({
      front: [{ gameCardId: 'devil', name: 'DEVIL JIN', aliases: ['JIN KAZAMA'] }],
      energy: [{ gameCardId: 'jin', name: 'JIN KAZAMA' }],
    });
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'devil')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'jin')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(G.activeResolution).toBeUndefined();
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'jin']);
    expect(ids(G.playerField.energyLine)).toEqual(['devil']);
  });

  it("matches a card's alias against another card's printed name in either order", () => {
    const s = setup({
      front: [{ gameCardId: 'jin', name: 'JIN KAZAMA' }],
      energy: [{ gameCardId: 'devil', name: 'DEVIL JIN', aliases: ['JIN KAZAMA'] }],
    });
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'jin')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'devil')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'devil']);
    expect(ids(G.playerField.energyLine)).toEqual(['jin']);
  });

  it('matches two cards that share an alias but not a printed name', () => {
    const s = setup({
      front: [{ gameCardId: 'devil', name: 'DEVIL JIN', aliases: ['JIN KAZAMA'] }],
      energy: [
        { gameCardId: 'angel', name: 'ANGEL JIN', aliases: ['KAZUYA', 'JIN KAZAMA'] },
      ],
    });
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'devil')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'angel')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'angel']);
    expect(ids(G.playerField.energyLine)).toEqual(['devil']);
  });

  it('does not match cards whose printed names and aliases are all different', () => {
    const s = setup({
      front: [{ gameCardId: 'devil', name: 'DEVIL JIN', aliases: ['JIN KAZAMA'] }],
      energy: [{ gameCardId: 'asuka', name: 'ASUKA KAZAMA', aliases: ['ASUKA'] }],
    });
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'devil')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'asuka')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'devil']);
    expect(ids(G.playerField.energyLine)).toEqual(['asuka']);
  });

  it('uses only an active live replacement name, dropping printed name, treatedAsNames, and aliases', () => {
    const replacementToLili = [
      {
        id: 'devil-rename',
        timing: 'continuous' as const,
        nameReplacement: { name: 'LILI' },
        actions: [],
      },
    ];
    const matching = setup({
      front: [
        {
          gameCardId: 'devil',
          name: 'DEVIL JIN',
          aliases: ['JIN KAZAMA'],
          treatedAsNames: ['DEVIL JIN', 'JIN KAZAMA'],
          abilities: replacementToLili,
        },
      ],
      energy: [{ gameCardId: 'lili-b', name: 'LILI' }],
    });
    expect(matching.G.stage).toBe('pickAbilityTarget');
    expect(pick(matching.G, 'devil')).not.toBe(INVALID_MOVE);
    expect(pick(matching.G, 'lili-b')).not.toBe(INVALID_MOVE);
    expect(confirm(matching)).not.toBe(INVALID_MOVE);
    expect(ids(matching.G.playerField.frontLine)).toEqual(['lili', 'lili-b']);
    expect(ids(matching.G.playerField.energyLine)).toEqual(['devil']);

    for (const staleName of ['JIN KAZAMA', 'DEVIL JIN']) {
      const stale = setup({
        front: [
          {
            gameCardId: 'devil',
            name: 'DEVIL JIN',
            aliases: ['JIN KAZAMA'],
            treatedAsNames: ['DEVIL JIN', 'JIN KAZAMA'],
            abilities: replacementToLili,
          },
        ],
        energy: [{ gameCardId: 'stale', name: staleName }],
      });
      expect(stale.G.stage).toBe('pickAbilityTarget');
      expect(pick(stale.G, 'devil')).not.toBe(INVALID_MOVE);
      expect(pick(stale.G, 'stale')).not.toBe(INVALID_MOVE);
      expect(confirm(stale)).not.toBe(INVALID_MOVE);
      expect(ids(stale.G.playerField.frontLine)).toEqual(['lili', 'devil']);
      expect(ids(stale.G.playerField.energyLine)).toEqual(['stale']);
    }

    // Active replacement equal to the printed name still drops stale treatedAsNames.
    const sameAsPrinted = setup({
      front: [
        {
          gameCardId: 'alisa',
          name: 'ALISA',
          treatedAsNames: ['ALISA', 'LILI'],
          abilities: [
            {
              id: 'alisa-rename-self',
              timing: 'continuous' as const,
              nameReplacement: { name: 'ALISA' },
              actions: [],
            },
          ],
        },
      ],
      energy: [{ gameCardId: 'lili-b', name: 'LILI' }],
    });
    expect(sameAsPrinted.G.stage).toBe('pickAbilityTarget');
    expect(pick(sameAsPrinted.G, 'alisa')).not.toBe(INVALID_MOVE);
    expect(pick(sameAsPrinted.G, 'lili-b')).not.toBe(INVALID_MOVE);
    expect(confirm(sameAsPrinted)).not.toBe(INVALID_MOVE);
    expect(ids(sameAsPrinted.G.playerField.frontLine)).toEqual(['lili', 'alisa']);
    expect(ids(sameAsPrinted.G.playerField.energyLine)).toEqual(['lili-b']);
  });

  it('refuses to swap in swapHandler directly when the relation fails', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [createTestCard({ gameCardId: 'a', name: 'LILI' })];
    G.playerField.energyLine = [createTestCard({ gameCardId: 'b', name: 'ASUKA KAZAMA' })];
    const result = swapHandler(
      G,
      {
        type: 'swap',
        target: 'choice',
        chosenTargets: ['a', 'b'],
        selectionRelation: { type: 'sharedAttribute', attribute: 'name' },
      },
      'a',
      '0',
      0,
    );
    expect(result).toBe(0);
    expect(ids(G.playerField.frontLine)).toEqual(['a']);
    expect(ids(G.playerField.energyLine)).toEqual(['b']);
  });
});

it('compares registered rule names on native copies without matching unrelated printings', () => {
  const G = createTestGameState();
  const prints = [
    createTestCard({ cardNumber: 'TEST-001', name: 'A', treatedAsNames: ['Shared'] }),
    createTestCard({ cardNumber: 'TEST-002', name: 'Shared' }),
    createTestCard({ cardNumber: 'TEST-003', name: 'Other' }),
  ];
  G.playerField.frontLine = prints.map((card) => createNativeInstance(card, card.cardNumber));
  withCardDefinitions(
    (key) => prints.find((card) => card.cardNumber === key),
    () => {
      const rule = { type: 'sharedAttribute', attribute: 'name' } as const;
      expect(matchesSelectionRelation(G, rule, ['TEST-001', 'TEST-002'])).toBe(true);
      expect(matchesSelectionRelation(G, rule, ['TEST-001', 'TEST-003'])).toBe(false);
    },
  );
});

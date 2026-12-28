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

  it('uses only a live replacement name, dropping the printed name and old aliases', () => {
    const replacement = [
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
          abilities: replacement,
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
      const { G } = setup({
        front: [
          {
            gameCardId: 'devil',
            name: 'DEVIL JIN',
            aliases: ['JIN KAZAMA'],
            abilities: replacement,
          },
        ],
        energy: [{ gameCardId: 'stale', name: staleName }],
      });
      expect(G.stage).not.toBe('pickAbilityTarget');
      expect(G.pendingAbilities).toHaveLength(0);
      expect(ids(G.playerField.frontLine)).toEqual(['lili', 'devil']);
      expect(ids(G.playerField.energyLine)).toEqual(['stale']);
    }
  });

  it('rejects a first pick that has no matching partner in the remaining group', () => {
    const s = setup({
      front: [
        { gameCardId: 'lili-a', name: 'LILI' },
        { gameCardId: 'asuka', name: 'ASUKA KAZAMA' },
      ],
      energy: [{ gameCardId: 'lili-b', name: 'LILI' }],
    });
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(G.activeResolution?.validTargets).not.toContain('asuka');
    expect(pick(G, 'asuka')).toBe(INVALID_MOVE);
    expect(G.activeResolution?.targets ?? []).toEqual([]);
    expect(pick(G, 'lili-a')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'lili-b')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-b', 'asuka']);
    expect(ids(G.playerField.energyLine)).toEqual(['lili-a']);
  });

  it('skips selection when an optional group holds the only matching partner', () => {
    const G = createTestGameState();
    const events = createTestEvents();
    const originalSetStage = events.setStage;
    events.setStage = vi.fn((stage: string) => {
      G.stage = stage as Stage;
      originalSetStage(stage);
    });
    const ctx = createTestCtx({ currentPlayer: '0', playOrder: ['0', '1'] });
    const ability = liliAbility();
    const [action] = ability.actions;
    const lili = createTestCard({
      gameCardId: 'lili',
      name: 'LILI',
      abilities: [
        {
          ...ability,
          actions: [
            {
              ...action,
              targetGroups: [
                action.targetGroups[0],
                {
                  count: 1,
                  restrictions: {
                    targetField: 'self' as const,
                    type: 'character' as const,
                    zones: ['energyLine' as const],
                    name: 'ASUKA KAZAMA',
                  },
                },
                {
                  restrictions: {
                    targetField: 'self' as const,
                    type: 'character' as const,
                    zones: ['energyLine' as const],
                    name: 'LILI',
                  },
                },
              ],
            },
          ],
        },
      ],
    });
    G.playerField.frontLine = [lili, createTestCard({ gameCardId: 'lili-a', name: 'LILI' })];
    G.playerField.energyLine = [
      createTestCard({ gameCardId: 'asuka', name: 'ASUKA KAZAMA' }),
      createTestCard({ gameCardId: 'lili-b', name: 'LILI' }),
    ];
    triggerAbilities(G, 'onAttack', { playerId: '0', sourceCardId: 'lili' });
    const res = resolvePendingAbilityQueue(G, '0');
    handleResolutionResult({ G, events, ctx, result: res });
    expect(G.stage).not.toBe('pickAbilityTarget');
    expect(G.pendingAbilities).toHaveLength(0);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-a']);
    expect(ids(G.playerField.energyLine)).toEqual(['asuka', 'lili-b']);
  });
});

type SinglePartnerOptions = { groups?: boolean; source?: Partial<Card> };

function singlePartnerAbility({ groups = false }: SinglePartnerOptions = {}) {
  const restrictions = {
    targetField: 'self' as const,
    type: 'character' as const,
    zones: ['energyLine' as const],
    maxSelection: 1,
  };
  return {
    id: 'single-partner-swap',
    timing: 'onAttack' as const,
    optional: true,
    description: 'You may swap this character with one character on your energy line with the same card name.',
    actions: [
      {
        type: 'swap' as const,
        target: 'choice' as const,
        ...(groups
          ? {
              targetGroups: [
                {
                  count: 1,
                  restrictions: {
                    targetField: 'self' as const,
                    type: 'character' as const,
                    zones: ['energyLine' as const],
                  },
                },
              ],
            }
          : { restrictions }),
        selectionRelation: { type: 'sharedAttribute' as const, attribute: 'name' as const },
      },
    ],
  };
}

function setupSinglePartner(energy: Partial<Card>[], options: SinglePartnerOptions = {}) {
  const G = createTestGameState();
  const events = createTestEvents();
  const originalSetStage = events.setStage;
  events.setStage = vi.fn((stage: string) => {
    G.stage = stage as Stage;
    originalSetStage(stage);
  });
  const ctx = createTestCtx({ currentPlayer: '0', playOrder: ['0', '1'] });
  G.playerField.frontLine = [
    createTestCard({
      gameCardId: 'lili',
      name: 'LILI',
      ...options.source,
      abilities: [singlePartnerAbility(options)],
    }),
  ];
  G.playerField.energyLine = energy.map((card) => createTestCard({ type: 'character', ...card }));
  triggerAbilities(G, 'onAttack', { playerId: '0', sourceCardId: 'lili' });
  const res = resolvePendingAbilityQueue(G, '0');
  handleResolutionResult({ G, events, ctx, result: res });
  return { G, events, ctx };
}

describe.each([{ groups: false }, { groups: true }])(
  'single-partner swap with same-name selection relation (targetGroups: $groups)',
  (options) => {
    it('swaps the source with a same-name partner', () => {
      const s = setupSinglePartner(
        [
          { gameCardId: 'lili-b', name: 'LILI' },
          { gameCardId: 'asuka', name: 'ASUKA KAZAMA' },
        ],
        options,
      );
      const { G } = s;
      expect(G.stage).toBe('pickAbilityTarget');
      expect(G.activeResolution?.validTargets).toEqual(['lili-b']);
      expect(pick(G, 'asuka')).toBe(INVALID_MOVE);
      expect(pick(G, 'lili-b')).not.toBe(INVALID_MOVE);
      expect(confirm(s)).not.toBe(INVALID_MOVE);
      expect(ids(G.playerField.frontLine)).toEqual(['lili-b']);
      expect(ids(G.playerField.energyLine)).toEqual(['lili', 'asuka']);
      expect(G.pendingAbilities).toHaveLength(0);
    });

    it('does not prompt when no partner shares the source card name', () => {
      const { G } = setupSinglePartner([{ gameCardId: 'asuka', name: 'ASUKA KAZAMA' }], options);
      expect(G.stage).not.toBe('pickAbilityTarget');
      expect(G.pendingAbilities).toHaveLength(0);
      expect(ids(G.playerField.frontLine)).toEqual(['lili']);
      expect(ids(G.playerField.energyLine)).toEqual(['asuka']);
    });
  },
);

type UngroupedRestrictions = {
  minSelection?: number;
  maxSelection?: number;
  allowedSelectionCounts?: number[];
  uniqueProperty?: 'name';
};

function setupUngrouped(
  board: Board,
  restrictions: UngroupedRestrictions,
  optional = true,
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
    abilities: [
      {
        id: 'ungrouped-swap',
        timing: 'onAttack' as const,
        optional,
        description: 'Swap characters with the same card name.',
        actions: [
          {
            type: 'swap' as const,
            target: 'choice' as const,
            restrictions: {
              targetField: 'self' as const,
              type: 'character' as const,
              zones: ['frontLine' as const, 'energyLine' as const],
              excludeSource: true,
              ...restrictions,
            },
            selectionRelation: { type: 'sharedAttribute' as const, attribute: 'name' as const },
          },
        ],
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
  triggerAbilities(G, 'onAttack', { playerId: '0', sourceCardId: 'lili' });
  const res = resolvePendingAbilityQueue(G, '0');
  handleResolutionResult({ G, events, ctx, result: res });
  return { G, events, ctx };
}

describe('swap selection relation completion sizes', () => {
  it('completes a mandatory two-pick swap with minSelection 2 and no maxSelection', () => {
    const s = setupUngrouped(
      {
        front: [{ gameCardId: 'lili-a', name: 'LILI' }],
        energy: [
          { gameCardId: 'lili-b', name: 'LILI' },
          { gameCardId: 'lili-c', name: 'LILI' },
        ],
      },
      { minSelection: 2 },
      false,
    );
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'lili-a')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'lili-b')).not.toBe(INVALID_MOVE);
    expect(G.activeResolution?.targets).toEqual(['lili-a', 'lili-b']);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-b']);
    expect(ids(G.playerField.energyLine)).toEqual(['lili-a', 'lili-c']);
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('swaps one pick with the source when allowedSelectionCounts includes 1', () => {
    const s = setupUngrouped(
      { energy: [{ gameCardId: 'lili-b', name: 'LILI' }] },
      { maxSelection: 2, allowedSelectionCounts: [1, 2] },
    );
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'lili-b')).not.toBe(INVALID_MOVE);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili-b']);
    expect(ids(G.playerField.energyLine)).toEqual(['lili']);
    expect(G.pendingAbilities).toHaveLength(0);
  });
});

describe.each([{ groups: false }, { groups: true }])(
  'replacement pick on a limit-one swap (targetGroups: $groups)',
  (options) => {
    it('replaces the selected partner with another legal partner', () => {
      const s = setupSinglePartner(
        [
          { gameCardId: 'lili-b', name: 'LILI' },
          { gameCardId: 'lili-c', name: 'LILI' },
        ],
        options,
      );
      const { G } = s;
      expect(G.stage).toBe('pickAbilityTarget');
      expect(pick(G, 'lili-b')).not.toBe(INVALID_MOVE);
      expect(G.activeResolution?.targets).toEqual(['lili-b']);
      expect(pick(G, 'lili-c')).not.toBe(INVALID_MOVE);
      expect(G.activeResolution?.targets).toEqual(['lili-c']);
      expect(confirm(s)).not.toBe(INVALID_MOVE);
      expect(ids(G.playerField.frontLine)).toEqual(['lili-c']);
      expect(ids(G.playerField.energyLine).sort()).toEqual(['lili', 'lili-b']);
    });
  },
);

describe('swap selection relation name replacements and restrictions', () => {
  it('drops aliases when a live replacement restores the printed name', () => {
    const { G } = setup({
      front: [
        {
          gameCardId: 'printed',
          name: 'PRINTED',
          aliases: ['ALIAS'],
          abilities: [
            {
              id: 'printed-rename',
              timing: 'continuous' as const,
              nameReplacement: { name: 'PRINTED' },
              actions: [],
            },
          ],
        },
      ],
      energy: [{ gameCardId: 'alias', name: 'ALIAS' }],
    });
    expect(G.stage).not.toBe('pickAbilityTarget');
    expect(G.pendingAbilities).toHaveLength(0);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'printed']);
    expect(ids(G.playerField.energyLine)).toEqual(['alias']);
  });

  it('does not offer a same-name pair that violates uniqueProperty on group 2', () => {
    const G = createTestGameState();
    const events = createTestEvents();
    const originalSetStage = events.setStage;
    events.setStage = vi.fn((stage: string) => {
      G.stage = stage as Stage;
      originalSetStage(stage);
    });
    const ctx = createTestCtx({ currentPlayer: '0', playOrder: ['0', '1'] });
    const ability = liliAbility();
    const [action] = ability.actions;
    const lili = createTestCard({
      gameCardId: 'lili',
      name: 'LILI',
      abilities: [
        {
          ...ability,
          actions: [
            {
              ...action,
              targetGroups: [
                action.targetGroups[0],
                {
                  ...action.targetGroups[1],
                  restrictions: {
                    ...action.targetGroups[1].restrictions,
                    uniqueProperty: 'name',
                  },
                },
              ],
            },
          ],
        },
      ],
    });
    G.playerField.frontLine = [lili, createTestCard({ gameCardId: 'lili-a', name: 'LILI' })];
    G.playerField.energyLine = [createTestCard({ gameCardId: 'lili-b', name: 'LILI' })];
    triggerAbilities(G, 'onAttack', { playerId: '0', sourceCardId: 'lili' });
    const res = resolvePendingAbilityQueue(G, '0');
    handleResolutionResult({ G, events, ctx, result: res });
    expect(G.stage).not.toBe('pickAbilityTarget');
    expect(G.pendingAbilities).toHaveLength(0);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-a']);
    expect(ids(G.playerField.energyLine)).toEqual(['lili-b']);
  });

  it.each([1, 2])('prompts for a taxed same-name pair only when jointly affordable (ap=%s)', (ap) => {
    const tax = [
      {
        id: 'tax',
        timing: 'continuous' as const,
        actions: [],
        protection: [
          {
            actions: ['all' as const],
            sourceOwner: 'any' as const,
            enforcement: { mode: 'tax' as const, cost: { ap: 1 } },
          },
        ],
      },
    ];
    const G = createTestGameState();
    G.playerField.apAvailable = ap;
    const events = createTestEvents();
    const originalSetStage = events.setStage;
    events.setStage = vi.fn((stage: string) => {
      G.stage = stage as Stage;
      originalSetStage(stage);
    });
    const ctx = createTestCtx({ currentPlayer: '0', playOrder: ['0', '1'] });
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'lili', name: 'LILI', abilities: [liliAbility()] }),
      createTestCard({ gameCardId: 'lili-a', name: 'LILI', abilities: tax }),
    ];
    G.playerField.energyLine = [
      createTestCard({ gameCardId: 'lili-b', name: 'LILI', abilities: tax }),
    ];
    triggerAbilities(G, 'onAttack', { playerId: '0', sourceCardId: 'lili' });
    const res = resolvePendingAbilityQueue(G, '0');
    handleResolutionResult({ G, events, ctx, result: res });
    if (ap === 1) {
      expect(G.stage).not.toBe('pickAbilityTarget');
      expect(G.pendingAbilities).toHaveLength(0);
    } else {
      expect(G.stage).toBe('pickAbilityTarget');
    }
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-a']);
    expect(ids(G.playerField.energyLine)).toEqual(['lili-b']);
  });
});

describe.each([{ groups: false }, { groups: true }])(
  'limit-one replacement with a source alias (targetGroups: $groups)',
  (options) => {
    it('replaces the selected partner with a partner that matches only a source alias', () => {
      const s = setupSinglePartner(
        [
          { gameCardId: 'partner-a', name: 'SOURCE' },
          { gameCardId: 'partner-b', name: 'ALIAS_B' },
        ],
        { ...options, source: { name: 'SOURCE', aliases: ['ALIAS_B'] } },
      );
      const { G } = s;
      expect(G.stage).toBe('pickAbilityTarget');
      expect(pick(G, 'partner-a')).not.toBe(INVALID_MOVE);
      expect(G.activeResolution?.targets).toEqual(['partner-a']);
      expect(pick(G, 'partner-b')).not.toBe(INVALID_MOVE);
      expect(G.activeResolution?.targets).toEqual(['partner-b']);
      expect(confirm(s)).not.toBe(INVALID_MOVE);
      expect(ids(G.playerField.frontLine)).toEqual(['partner-b']);
      expect(ids(G.playerField.energyLine).sort()).toEqual(['lili', 'partner-a']);
      expect(G.pendingAbilities).toHaveLength(0);
    });
  },
);

describe('swap selection relation allowed counts and prefix restrictions', () => {
  it('appends both picks of a mandatory swap with allowedSelectionCounts [2]', () => {
    const s = setupUngrouped(
      {
        front: [{ gameCardId: 'lili-a', name: 'LILI' }],
        energy: [{ gameCardId: 'lili-b', name: 'LILI' }],
      },
      { allowedSelectionCounts: [2] },
      false,
    );
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'lili-a')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'lili-b')).not.toBe(INVALID_MOVE);
    expect(G.activeResolution?.targets).toEqual(['lili-a', 'lili-b']);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'lili-b']);
    expect(ids(G.playerField.energyLine)).toEqual(['lili-a']);
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('skips a mandatory two-pick swap whose only pair shares a printed name under uniqueProperty', () => {
    const { G } = setupUngrouped(
      {
        front: [{ gameCardId: 'pair-a', name: 'PAIR' }],
        energy: [{ gameCardId: 'pair-b', name: 'PAIR' }],
      },
      { minSelection: 2, uniqueProperty: 'name' },
      false,
    );
    expect(G.stage).not.toBe('pickAbilityTarget');
    expect(G.pendingAbilities).toHaveLength(0);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'pair-a']);
    expect(ids(G.playerField.energyLine)).toEqual(['pair-b']);
  });

  it('completes a mandatory two-pick swap with different printed names sharing an alias under uniqueProperty', () => {
    const s = setupUngrouped(
      {
        front: [{ gameCardId: 'alpha', name: 'ALPHA', aliases: ['SHARED'] }],
        energy: [{ gameCardId: 'beta', name: 'BETA', aliases: ['SHARED'] }],
      },
      { minSelection: 2, uniqueProperty: 'name' },
      false,
    );
    const { G } = s;
    expect(G.stage).toBe('pickAbilityTarget');
    expect(pick(G, 'alpha')).not.toBe(INVALID_MOVE);
    expect(pick(G, 'beta')).not.toBe(INVALID_MOVE);
    expect(G.activeResolution?.targets).toEqual(['alpha', 'beta']);
    expect(confirm(s)).not.toBe(INVALID_MOVE);
    expect(ids(G.playerField.frontLine)).toEqual(['lili', 'beta']);
    expect(ids(G.playerField.energyLine)).toEqual(['alpha']);
    expect(G.pendingAbilities).toHaveLength(0);
  });
});

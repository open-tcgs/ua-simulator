import { describe, it, expect, vi, beforeEach } from 'vitest';
import { INVALID_MOVE } from 'boardgame.io/core';
import type { Card } from '@core-types';
import type { PlayCardAction } from '../../../types/actions/playCard';
import { createTestAbility, createTestCard, createTestGameState } from '../../test/factories';
import { canSelectAndPlayPlacement, executeSelectAndPlayCard } from './executeSelectAndPlayCard';
import { orchestration } from '../../moves/ability';

vi.mock('../execute', () => ({
  executeActions: vi.fn(),
}));

vi.mock('../mutators/playCardLogic', () => ({
  playCardLogic: vi.fn(),
}));

vi.mock('./pendingAbility/resolvePendingAbilityQueue', () => ({
  resolvePendingAbilityQueue: vi.fn(),
}));

import { executeActions } from '../execute';
import { playCardLogic } from '../mutators/playCardLogic';
import { resolvePendingAbilityQueue } from './pendingAbility/resolvePendingAbilityQueue';

describe('executeSelectAndPlayCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects a prohibited placement through the public wrapper before creating a pending play transaction', () => {
    const decision = { decisionId: 'invalid-placement', revision: 0 };
    const handCard = createTestCard({
      gameCardId: 'UA54BT/MST-1-026',
      cardNumber: 'UA54BT/MST-1-026',
      playRestrictions: [{ zone: 'frontLine', conditions: [{ type: 'never' }] }],
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [handCard],
      },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
        resolutionDecision: decision,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice' }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const before = structuredClone(G);
    expect(
      orchestration.selectAndPlayCard(
        G,
        '0',
        handCard.gameCardId,
        'frontLine',
        undefined,
        decision,
      ),
    ).toBe(INVALID_MOVE);
    expect(executeActions).not.toHaveBeenCalled();
    expect(G).toEqual(before);
  });

  it.each([
    ['wrong source zone', { zones: ['sidelined'] }, {}],
    ['wrong color', { zones: ['hand'], restrictions: { color: ['red'] } }, { color: 'blue' }],
    ['AP restriction mismatch', { zones: ['hand'], restrictions: { apMin: 1 } }, { apCost: 0 }],
    [
      'required-energy restriction mismatch',
      { zones: ['hand'], restrictions: { energyMax: 2 } },
      { requiredEnergy: 3 },
    ],
  ] as Array<[string, Partial<PlayCardAction>, Partial<Card>]>)(
    'rejects %s before mutating selection state',
    (_label, actionFields, cardFields) => {
      const card = createTestCard({ gameCardId: `invalid-${_label}`, ...cardFields });
      const G = createTestGameState({
        playerField: { ...createTestGameState().playerField, hand: [card] },
        activeResolution: {
          ability: createTestAbility(),
          playerId: '0',
          sourceCardId: 'source-1',
          actionIndex: 0,
        },
        pendingAbilities: [
          {
            ability: createTestAbility({
              actions: [{ type: 'playCard', target: 'choice', ...actionFields } as PlayCardAction],
            }),
            sourceCardId: 'source-1',
            playerId: '0',
          },
        ],
      });
      const before = structuredClone(G);

      expect(executeSelectAndPlayCard(G, '0', card.gameCardId, 'frontLine')).toEqual({
        status: 'INVALID',
        playerId: '0',
      });
      expect(G).toEqual(before);
    },
  );

  it('admits MST-1-026 only on the energy line, including when that line needs replacement', () => {
    const apprentice = createTestCard({
      gameCardId: 'UA54BT/MST-1-026',
      cardNumber: 'UA54BT/MST-1-026',
      playRestrictions: [{ zone: 'frontLine', conditions: [{ type: 'never' }] }],
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [apprentice],
      },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice', raid: true }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    expect(canSelectAndPlayPlacement(G, '0', apprentice.gameCardId, 'frontLine')).toBe(false);
    expect(canSelectAndPlayPlacement(G, '0', apprentice.gameCardId, 'energyLine')).toBe(true);
    G.playerField.energyLine = Array.from({ length: 4 }, (_, index) =>
      createTestCard({ gameCardId: `energy-${index}` }),
    );
    expect(canSelectAndPlayPlacement(G, '0', apprentice.gameCardId, 'energyLine')).toBe(true);
  });

  it('rejects site cards on the front line before selection can mutate state', () => {
    const site = createTestCard({ type: 'site', gameCardId: 'site-card' });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, hand: [site] },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice', raid: true }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    expect(canSelectAndPlayPlacement(G, '0', site.gameCardId, 'frontLine')).toBe(false);
    expect(canSelectAndPlayPlacement(G, '0', site.gameCardId, 'energyLine')).toBe(true);
    G.playerField.frontLine = Array.from({ length: 4 }, (_, index) =>
      createTestCard({ gameCardId: `front-${index}` }),
    );
    expect(canSelectAndPlayPlacement(G, '0', site.gameCardId, 'frontLine')).toBe(false);
    const before = structuredClone(G);
    expect(executeSelectAndPlayCard(G, '0', site.gameCardId, 'frontLine')).toEqual({
      status: 'INVALID',
      playerId: '0',
    });
    expect(G).toEqual(before);
  });

  it('fails closed for an unknown card and does not inherit Raid mode from another pending card', () => {
    const apprentice = createTestCard({
      gameCardId: 'normal-only-card',
      playRestrictions: [{ zone: 'frontLine', source: 'normal', conditions: [{ type: 'never' }] }],
    });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, hand: [apprentice] },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice', raid: true }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
      pendingPlayCard: {
        cardId: 'different-card',
        playerId: '0',
        isRaid: true,
        resting: false,
      },
    });

    expect(canSelectAndPlayPlacement(G, '0', 'missing-card', 'frontLine')).toBe(false);
    expect(canSelectAndPlayPlacement(G, '0', apprentice.gameCardId, 'frontLine')).toBe(false);
  });

  it('fails closed outside a selectable action or matching pending placement', () => {
    const card = createTestCard({ gameCardId: 'unsupported-context-card' });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, hand: [card] },
      activeResolution: {
        ability: createTestAbility({ actions: [{ type: 'draw', count: 1 }] }),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [{ type: 'draw', count: 1 }] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    expect(canSelectAndPlayPlacement(G, '0', card.gameCardId, 'frontLine')).toBe(false);
    expect(canSelectAndPlayPlacement(G, '0', 'missing-card', 'frontLine')).toBe(false);
  });

  it('rejects a restricted matching pending placement before mutating state', () => {
    const card = createTestCard({
      gameCardId: 'restricted-pending-card',
      playRestrictions: [{ zone: 'frontLine', conditions: [{ type: 'never' }] }],
    });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, hand: [card] },
      activeResolution: {
        ability: createTestAbility({ actions: [{ type: 'draw', count: 1 }] }),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [{ type: 'draw', count: 1 }] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
      pendingPlayCard: {
        cardId: card.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
      },
    });
    const before = structuredClone(G);

    expect(canSelectAndPlayPlacement(G, '0', card.gameCardId, 'frontLine')).toBe(false);
    expect(executeSelectAndPlayCard(G, '0', card.gameCardId, 'frontLine')).toEqual({
      status: 'INVALID',
      playerId: '0',
    });
    expect(G).toEqual(before);
  });

  it('applies the requested Raid mode when checking source-specific restrictions', () => {
    const card = createTestCard({
      gameCardId: 'raid-mode-card',
      keywords: { raid: { name: 'raid', value: 1 } },
      playRestrictions: [{ zone: 'frontLine', source: 'normal', conditions: [{ type: 'never' }] }],
    });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, hand: [card] },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice', raid: true }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    expect(canSelectAndPlayPlacement(G, '0', card.gameCardId, 'frontLine')).toBe(false);
    G.playerField.frontLine = [createTestCard({ gameCardId: 'raid-base', cardNumber: 'BASE-1' })];
    card.raidTargets = ['BASE-1'];
    expect(canSelectAndPlayPlacement(G, '0', card.gameCardId, 'frontLine', 'raid')).toBe(true);
  });

  it('rejects a forged Raid mode for an ordinary action without mutating state', () => {
    const card = createTestCard({ gameCardId: 'ordinary-card' });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, hand: [card] },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [{ type: 'playCard', target: 'choice' }] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });
    const before = structuredClone(G);

    expect(canSelectAndPlayPlacement(G, '0', card.gameCardId, 'frontLine', 'raid')).toBe(false);
    expect(executeSelectAndPlayCard(G, '0', card.gameCardId, 'frontLine', 'raid')).toEqual({
      status: 'INVALID',
      playerId: '0',
    });
    expect(G).toEqual(before);
  });

  it('allows both ordinary play and Raid for a mixed-entry action only with a legal base', () => {
    const card = createTestCard({
      gameCardId: 'mixed-card',
      raidTargets: ['BASE-1'],
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [card],
        frontLine: [createTestCard({ gameCardId: 'base', cardNumber: 'BASE-1' })],
      },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice', entryMode: 'playOrRaid' }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    expect(canSelectAndPlayPlacement(G, '0', card.gameCardId, 'frontLine', 'play')).toBe(true);
    expect(canSelectAndPlayPlacement(G, '0', card.gameCardId, 'frontLine', 'raid')).toBe(true);
  });

  it('retains mixed-entry Raid permission after the parent action cursor advances', () => {
    const card = createTestCard({ gameCardId: 'pending-mixed-card', raidTargets: ['BASE-1'] });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [card],
        frontLine: [createTestCard({ gameCardId: 'base', cardNumber: 'BASE-1' })],
      },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        actionIndex: 1,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [{ type: 'draw', count: 1 }] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
      pendingPlayCard: {
        cardId: card.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
        entryMode: 'playOrRaid',
      },
    });

    expect(canSelectAndPlayPlacement(G, '0', card.gameCardId, 'frontLine', 'raid')).toBe(true);
  });

  it('returns 0 when there is no active resolution', () => {
    const G = createTestGameState();

    expect(executeSelectAndPlayCard(G, '0', 'card-1', 'frontLine')).toBe(0);
    expect(executeActions).not.toHaveBeenCalled();
    expect(playCardLogic).not.toHaveBeenCalled();
  });

  it('returns 0 when there is no pending ability', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
    });

    expect(executeSelectAndPlayCard(G, '0', 'card-1', 'frontLine')).toBe(0);
    expect(executeActions).not.toHaveBeenCalled();
    expect(playCardLogic).not.toHaveBeenCalled();
  });

  it('executes the selected action, advances the cursor, and clears pendingPlayCard', () => {
    const handCard = createTestCard({ gameCardId: 'hand-card' });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [handCard],
      },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
        lastActionResultCount: 2,
        context: { playerId: '0', sourceCardId: 'source-1' },
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice', playState: 'active' }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
          context: { playerId: '0', sourceCardId: 'source-1' },
        },
      ],
    });

    vi.mocked(executeActions).mockImplementationOnce(() => {
      G.pendingPlayCard = {
        cardId: handCard.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
      };
      return 1;
    });
    vi.mocked(playCardLogic).mockReturnValue(false);

    const result = executeSelectAndPlayCard(G, '0', handCard.gameCardId, 'frontLine');

    expect(result).toBe(1);
    expect(G.activeResolution?.targets).toEqual([handCard.gameCardId]);
    expect(G.activeResolution?.actionIndex).toBe(1);
    expect(executeActions).toHaveBeenCalledWith(
      G,
      [
        {
          type: 'playCard',
          target: 'choice',
          playState: 'active',
          chosenTargets: [handCard.gameCardId],
        },
      ],
      'source-1',
      '0',
      2,
      { playerId: '0', sourceCardId: 'source-1' },
    );
    expect(playCardLogic).toHaveBeenCalledWith(G, '0', handCard.gameCardId, 'frontLine', 'hand', {
      restForDuration: 0,
      triggerOnPlayed: true,
    });
    expect(G.pendingPlayCard).toBeUndefined();
  });

  it('can select the Raid branch and pause for a Raid target', () => {
    const handCard = createTestCard({ gameCardId: 'raid-card', raidTargets: ['Base'] });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [handCard],
        frontLine: [createTestCard({ gameCardId: 'base-card', cardNumber: 'Base' })],
      },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice', raid: true }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    vi.mocked(executeActions).mockImplementationOnce(() => {
      G.pendingPlayCard = {
        cardId: handCard.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
        isRaid: true,
      };
      return 1;
    });

    const result = executeSelectAndPlayCard(G, '0', handCard.gameCardId, 'frontLine', 'raid');

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickRaidTarget',
      playerId: '0',
    });
    expect(executeActions).toHaveBeenCalledWith(
      G,
      [{ type: 'playCard', target: 'choice', raid: true, chosenTargets: [handCard.gameCardId] }],
      'source-1',
      '0',
      undefined,
      undefined,
    );
    expect(playCardLogic).not.toHaveBeenCalled();
    expect(G.pendingPlayCard?.isRaid).toBe(true);
  });

  it('uses the pending play card owner and source zone when finishing the play', () => {
    const opponentHandCard = createTestCard({ gameCardId: 'opp-hand-card' });
    const G = createTestGameState({
      playerTwoField: {
        ...createTestGameState().playerTwoField,
        hand: [opponentHandCard],
      },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '1',
        sourceCardId: 'trigger-source',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice', playState: 'resting' }],
          }),
          sourceCardId: 'trigger-source',
          playerId: '1',
        },
      ],
    });

    vi.mocked(executeActions).mockImplementationOnce(() => {
      G.pendingPlayCard = {
        cardId: opponentHandCard.gameCardId,
        playerId: '1',
        resting: true,
        fromZone: 'sidelined',
      };
      return 1;
    });
    vi.mocked(playCardLogic).mockReturnValue(false);

    const result = executeSelectAndPlayCard(G, '0', opponentHandCard.gameCardId, 'energyLine');

    expect(result).toBe(1);
    expect(playCardLogic).toHaveBeenCalledWith(
      G,
      '1',
      opponentHandCard.gameCardId,
      'energyLine',
      'sidelined',
      {
        restForDuration: 1,
        triggerOnPlayed: true,
      },
    );
  });

  it('passes persisted provenance and uses resolution for an unknown selected-play origin', () => {
    const selected = createTestCard({ gameCardId: 'selected-card' });
    const source = createTestCard({ gameCardId: 'selected-source' });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, frontLine: [source] },
      resolution: [selected],
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: source.gameCardId,
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [{ type: 'playCard', target: 'choice' }] }),
          sourceCardId: source.gameCardId,
          playerId: '0',
        },
      ],
    });
    const zoneChangeCause = {
      category: 'ability' as const,
      sourceCardId: source.gameCardId,
      sourcePlayerId: '0',
      sourceAbilityId: 'selected-source-main',
    };
    vi.mocked(executeActions).mockImplementationOnce(() => {
      G.pendingPlayCard = {
        cardId: selected.gameCardId,
        playerId: '0',
        resting: false,
        zoneChangeCause,
      };
      return 1;
    });
    vi.mocked(playCardLogic).mockReturnValue(false);

    executeSelectAndPlayCard(G, '0', selected.gameCardId, 'frontLine');

    expect(playCardLogic).toHaveBeenCalledWith(
      G,
      '0',
      selected.gameCardId,
      'frontLine',
      'resolution',
      {
        restForDuration: 0,
        triggerOnPlayed: true,
        zoneChangeCause,
      },
    );
  });

  it('passes explicit on-play suppression from a pending selected play', () => {
    const handCard = createTestCard({ gameCardId: 'suppressed-card' });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [handCard],
      },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice' }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    vi.mocked(executeActions).mockImplementationOnce(() => {
      G.pendingPlayCard = {
        cardId: handCard.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
        triggerOnPlayed: false,
      };
      return 1;
    });
    vi.mocked(playCardLogic).mockReturnValue(false);

    const result = executeSelectAndPlayCard(G, '0', handCard.gameCardId, 'frontLine');

    expect(result).toBe(1);
    expect(playCardLogic).toHaveBeenCalledWith(G, '0', handCard.gameCardId, 'frontLine', 'hand', {
      restForDuration: 0,
      triggerOnPlayed: false,
    });
  });

  it('supports finishing a trigger play queued from life', () => {
    const lifeCard = createTestCard({ gameCardId: 'life-card' });
    const G = createTestGameState({
      playerTwoField: {
        ...createTestGameState().playerTwoField,
        life: [lifeCard],
      },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '1',
        sourceCardId: 'trigger-source',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice', playState: 'resting' }],
          }),
          sourceCardId: 'trigger-source',
          playerId: '1',
        },
      ],
    });

    vi.mocked(executeActions).mockImplementationOnce(() => {
      G.pendingPlayCard = {
        cardId: lifeCard.gameCardId,
        playerId: '1',
        resting: true,
        fromZone: 'life',
      };
      return 1;
    });
    vi.mocked(playCardLogic).mockReturnValue(false);

    const result = executeSelectAndPlayCard(G, '0', lifeCard.gameCardId, 'frontLine');

    expect(result).toBe(1);
    expect(playCardLogic).toHaveBeenCalledWith(G, '1', lifeCard.gameCardId, 'frontLine', 'life', {
      restForDuration: 1,
      triggerOnPlayed: true,
    });
  });

  it('places an existing pending play before treating the same card as a later ability target', () => {
    const sidelinedCard = createTestCard({ gameCardId: 'pending-card' });
    const G = createTestGameState({
      playerTwoField: {
        ...createTestGameState().playerTwoField,
        sidelined: [sidelinedCard],
      },
      activeResolution: {
        ability: createTestAbility({
          actions: [{ type: 'modifyBP', target: 'choice', amount: 1000 }],
        }),
        playerId: '1',
        sourceCardId: sidelinedCard.gameCardId,
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'modifyBP', target: 'choice', amount: 1000 }],
          }),
          sourceCardId: sidelinedCard.gameCardId,
          playerId: '1',
        },
      ],
      pendingPlayCard: {
        cardId: sidelinedCard.gameCardId,
        playerId: '1',
        resting: false,
        fromZone: 'sidelined',
      },
    });

    const waiting = {
      status: 'WAITING_FOR_INPUT',
      playerId: '1',
      stage: 'pickAbilityTarget',
    } as const;
    vi.mocked(playCardLogic).mockReturnValue(false);
    vi.mocked(resolvePendingAbilityQueue).mockReturnValue(waiting);

    const result = executeSelectAndPlayCard(G, '0', sidelinedCard.gameCardId, 'frontLine');

    expect(result).toEqual(waiting);
    expect(executeActions).not.toHaveBeenCalled();
    expect(playCardLogic).toHaveBeenCalledWith(
      G,
      '1',
      sidelinedCard.gameCardId,
      'frontLine',
      'sidelined',
      {
        restForDuration: 0,
        triggerOnPlayed: true,
      },
    );
    expect(resolvePendingAbilityQueue).toHaveBeenCalledWith(G, '1');
  });

  it('returns early when executeActions yields a resolution result', () => {
    const handCard = createTestCard({ gameCardId: 'card-1' });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [handCard],
      },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice' }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const waiting = {
      status: 'WAITING_FOR_INPUT',
      playerId: '0',
      stage: 'pickAbilityTarget',
    } as const;
    vi.mocked(executeActions).mockReturnValue(waiting);

    const result = executeSelectAndPlayCard(G, '0', 'card-1', 'frontLine');

    expect(result).toEqual(waiting);
    expect(G.activeResolution?.actionIndex).toBe(0);
    expect(playCardLogic).not.toHaveBeenCalled();
  });

  it('rejects an unsupported current action without mutating the resolution', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'draw', targetPlayer: 'self' }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeSelectAndPlayCard(G, '0', 'card-1', 'frontLine');

    expect(result).toEqual({ status: 'INVALID', playerId: '0' });
    expect(G.activeResolution?.targets).toBeUndefined();
    expect(G.activeResolution?.actionIndex).toBe(0);
    expect(executeActions).not.toHaveBeenCalled();
    expect(playCardLogic).not.toHaveBeenCalled();
  });

  it('bubbles a resolution result from playCardLogic and keeps pendingPlayCard intact', () => {
    const handCard = createTestCard({ gameCardId: 'hand-card' });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [handCard],
      },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice' }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    vi.mocked(executeActions).mockImplementationOnce(() => {
      G.pendingPlayCard = {
        cardId: handCard.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
      };
      return 1;
    });
    const waiting = {
      status: 'WAITING_FOR_INPUT',
      playerId: '0',
      stage: 'pickFieldReplacement',
    } as const;
    vi.mocked(playCardLogic).mockReturnValue(waiting);

    const result = executeSelectAndPlayCard(G, '0', handCard.gameCardId, 'frontLine');

    expect(result).toEqual(waiting);
    expect(G.pendingPlayCard).toEqual({
      cardId: handCard.gameCardId,
      playerId: '0',
      resting: false,
      fromZone: 'hand',
    });
  });

  it('continues the pending queue when playCardLogic queues nested onPlayed work', () => {
    const sidelinedEvent = createTestCard({ gameCardId: 'event-card', type: 'event' });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        sidelined: [sidelinedEvent],
      },
      activeResolution: {
        ability: createTestAbility(),
        playerId: '0',
        sourceCardId: 'source-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [{ type: 'playCard', target: 'choice', zones: ['sidelined'] }],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const waiting = {
      status: 'WAITING_FOR_INPUT',
      playerId: '0',
      stage: 'pickAbilityTarget',
    } as const;
    vi.mocked(executeActions).mockImplementationOnce(() => {
      G.pendingPlayCard = {
        cardId: sidelinedEvent.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'sidelined',
      };
      return 1;
    });
    vi.mocked(playCardLogic).mockReturnValue(true);
    vi.mocked(resolvePendingAbilityQueue).mockReturnValue(waiting);

    const result = executeSelectAndPlayCard(G, '0', sidelinedEvent.gameCardId, 'frontLine');

    expect(result).toEqual(waiting);
    expect(resolvePendingAbilityQueue).toHaveBeenCalledWith(G, '0');
    expect(G.pendingPlayCard).toBeUndefined();
  });

  it('retains saveResultAs and savedResultOwner when placement overflows into pickFieldReplacement', () => {
    const sidelinedCard = createTestCard({ gameCardId: 'sampleHelper-card', color: 'green', power: 2500 });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        sidelined: [sidelinedCard],
      },
      activeResolution: {
        ability: createTestAbility({
          id: 'EX17BT/REZ-2-039-onPlayed-play-ready',
          actions: [
            {
              type: 'playCard',
              target: 'choice',
              zones: ['sidelined'],
              saveResultAs: 'rez2-039-played',
            },
          ],
        }),
        playerId: '0',
        sourceCardId: 'fixtureDY-source',
        correlationId: 'corr-1',
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            id: 'EX17BT/REZ-2-039-onPlayed-play-ready',
            actions: [
              {
                type: 'playCard',
                target: 'choice',
                zones: ['sidelined'],
                saveResultAs: 'rez2-039-played',
              },
            ],
          }),
          sourceCardId: 'fixtureDY-source',
          playerId: '0',
        },
      ],
    });

    const savedResultOwner = {
      correlationId: 'corr-1',
      sourceCardId: 'fixtureDY-source',
      abilityId: 'EX17BT/REZ-2-039-onPlayed-play-ready',
    };
    const waiting = {
      status: 'WAITING_FOR_INPUT',
      playerId: '0',
      stage: 'pickFieldReplacement',
    } as const;

    vi.mocked(executeActions).mockImplementationOnce(() => {
      G.pendingPlayCard = {
        cardId: sidelinedCard.gameCardId,
        playerId: '0',
        resting: true,
        fromZone: 'sidelined',
        saveResultAs: 'rez2-039-played',
        savedResultOwner,
      };
      return 0;
    });
    vi.mocked(playCardLogic).mockImplementationOnce(() => {
      // Simulate moveCard overwriting G.pendingPlayCard on line overflow.
      G.pendingPlayCard = {
        cardId: sidelinedCard.gameCardId,
        playerId: '0',
        resting: true,
        fromZone: 'sidelined',
        targetZone: 'energyLine',
      };
      return waiting;
    });

    const result = executeSelectAndPlayCard(G, '0', sidelinedCard.gameCardId, 'energyLine');

    expect(result).toEqual(waiting);
    expect(G.pendingPlayCard?.saveResultAs).toBe('rez2-039-played');
    expect(G.pendingPlayCard?.savedResultOwner).toEqual(savedResultOwner);
  });
});

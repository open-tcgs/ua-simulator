import { describe, expect, it } from 'vitest';
import type { EffectAction } from '@core-types';
import { TopDeckActionSchema } from '../types/actions/deckWindow';
import { lookAtTopDeckHandler } from './actions/lookAtTopDeck';
import { createGame } from './createGame';
import { resolvePendingAbilityQueue } from './effectResolver';
import { orchestration } from './moves/deckOrdering';
import { abilityMoves, pickTargetMoves } from './stages/ability';
import { handleResolutionResult } from './stages/ability.utils';
import {
  createTestAbility,
  createTestCard,
  createTestCtx,
  createTestEvents,
  createTestGameState,
} from './test/factories';

const project = createGame({ playerOne: () => [], playerTwo: () => [] }).playerView!;
const look = {
  type: 'lookAtTopDeck',
  lookId: 'private',
  count: 1,
  visibility: 'look',
  viewer: 'opponent',
  deckOwner: 'opponent',
} as const;

type LookVariant = 'place' | 'exhaust' | 'hand';

function lookActions(variant: LookVariant): EffectAction[] {
  const actions: EffectAction[] = [
    variant === 'hand' ? { ...look, deckOwner: 'self' } : look,
    {
      type: 'moveLookedCards',
      lookId: 'private',
      decisionOwner: 'deckOwner',
      destination: variant === 'hand' ? 'hand' : 'sidelined',
      selectedVisibility: variant === 'hand' ? 'private' : undefined,
      selectionMin: 1,
      selectionMax: 1,
    },
  ];
  if (variant !== 'exhaust')
    actions.push({ type: 'placeRemainingLookedCards', lookId: 'private', destination: 'bottom' });
  return actions;
}

function afterLook(resolver: string, actions: EffectAction[], variant: LookVariant = 'place') {
  const opponent = resolver === '0' ? '1' : '0';
  const G = createTestGameState({ playerId: '0', playerTwoId: '1' });
  const own = resolver === '0' ? G.playerField : G.playerTwoField;
  const other = resolver === '0' ? G.playerTwoField : G.playerField;
  const ability = createTestAbility({ actions: [...lookActions(variant), ...actions] });
  own.frontLine = [
    createTestCard({ gameCardId: 'source', abilities: [ability] }),
    createTestCard({
      gameCardId: 'modifier',
      abilities: [
        {
          id: 'bonus',
          timing: 'continuous',
          actions: [],
          bpReferenceModifier: {
            amount: 1000,
            optional: true,
            referenceRestrictions: { type: 'character' },
          },
        },
      ],
    }),
  ];
  own.hand = [createTestCard({ gameCardId: 'reference', type: 'character', power: 3000 })];
  const deckOwner = variant === 'hand' ? own : other;
  deckOwner.deck = [createTestCard({ gameCardId: 'chosen', visibility: 'hidden' })];
  other.sidelined = [];
  other.frontLine = [createTestCard({ gameCardId: 'enemy', power: 4000 })];
  G.pendingAbilities = [{ playerId: resolver, sourceCardId: 'source', ability }];
  const ctx = createTestCtx({ currentPlayer: resolver });
  const events = createTestEvents();
  const first = resolvePendingAbilityQueue(G, resolver);
  const chooser = variant === 'hand' ? resolver : opponent;
  expect(first).toMatchObject({ stage: 'orderDeckCards', playerId: chooser });
  handleResolutionResult({ G, ctx, events, result: first });
  ctx.activePlayers = { [chooser]: 'orderDeckCards' };
  const result = orchestration.orderCards(G, resolver, {
    selectedIds: ['chosen'],
    order: [],
    position: 'bottom',
  });
  if (typeof result === 'string') throw new Error(result);
  const next = resolvePendingAbilityQueue(G, resolver, result.selectionCount);
  handleResolutionResult({ G, ctx, events, result: next });
  if (next.status !== 'WAITING_FOR_INPUT' || !next.stage) throw new Error(JSON.stringify(next));
  ctx.activePlayers = { [next.playerId]: next.stage };
  const view = (playerID: string | null) => project({ G, ctx, playerID }).activeResolution!;
  return { G, ctx, events, view, own, other, opponent };
}

describe.each(['0', '1'])('seat %s private look continuations', (resolver) => {
  it.each([
    ['place', 'sidelined', 'chosen'],
    ['exhaust', 'frontLine', 'enemy'],
  ] as const)(
    'allows the opponent to select and confirm a public target after %s',
    (variant, zone, id) => {
      const { G, ctx, events, view, other, opponent } = afterLook(
        resolver,
        [
          {
            type: 'moveToZone',
            target: 'opponentDecision',
            destinationZone: 'removal',
            restrictions: {
              zones: [zone],
              targetField: 'opponent',
              minSelection: 1,
              maxSelection: 1,
            },
          },
        ],
        variant,
      );
      expect(ctx.activePlayers).toEqual({ [opponent]: 'pickAbilityTarget' });
      expect(view(opponent).validTargets).toEqual([id]);
      for (const seat of [resolver, null]) expect(view(seat).validTargets).toBeUndefined();
      const prompt = view(opponent);
      expect(
        pickTargetMoves.pickAbilityTarget(
          { G },
          prompt.validTargets![0],
          prompt.resolutionDecision,
        ),
      ).toBeUndefined();
      expect(view(opponent).targets).toEqual([id]);
      expect(
        pickTargetMoves.confirmAbilityTargets(
          { G, ctx, events },
          view(opponent).resolutionDecision,
        ),
      ).toBeUndefined();
      expect(other.removal.map((card) => card.gameCardId)).toContain(id);
    },
  );

  it('preserves a privately moved hand target only for its owner', () => {
    const { G, ctx, events, view, own, opponent } = afterLook(
      resolver,
      [
        {
          type: 'moveToZone',
          target: 'choice',
          destinationZone: 'removal',
          restrictions: { zones: ['hand'], minSelection: 1, maxSelection: 1 },
        },
      ],
      'hand',
    );
    expect(ctx.activePlayers).toEqual({ [resolver]: 'pickAbilityTarget' });
    expect(own.hand.map((card) => card.gameCardId)).toContain('chosen');
    expect(G.publicReveals.some((reveal) => reveal.cardId === 'chosen')).toBe(false);
    expect(view(resolver).validTargets).toContain('chosen');
    for (const seat of [opponent, null]) expect(view(seat).validTargets).toBeUndefined();
    expect(
      pickTargetMoves.pickAbilityTarget({ G }, 'chosen', view(resolver).resolutionDecision),
    ).toBeUndefined();
    expect(view(resolver).targets).toEqual(['chosen']);
    expect(
      pickTargetMoves.confirmAbilityTargets({ G, ctx, events }, view(resolver).resolutionDecision),
    ).toBeUndefined();
    expect(own.removal.map((card) => card.gameCardId)).toContain('chosen');
  });
  it('preserves only the resolver’s current optional BP reference', () => {
    const { G, ctx, events, view, opponent } = afterLook(resolver, [
      { type: 'reveal', sourceZone: 'hand', destinationZone: 'hand', count: 1, isPublic: true },
      { type: 'saveBpReference', resultKey: 'bp' },
      {
        type: 'sideline',
        target: 'opponentChoice',
        restrictions: { dynamicBpMax: { source: 'savedBpReference', resultKey: 'bp' } },
      },
    ]);
    expect(ctx.activePlayers).toEqual({ [resolver]: 'resolveAbilities' });
    expect(G.activeResolution?.pendingBpReferenceDecision).toMatchObject({
      playerId: resolver,
      amount: 1000,
    });
    const active = G.activeResolution!;
    const references = active.savedBpReferences!;
    references.old = { ...references.bp, cardId: 'previous' };
    expect(Object.keys(view(resolver).savedBpReferences!)).toEqual(['bp']);
    expect(view(resolver).pendingBpReferenceDecision).toEqual(
      G.activeResolution?.pendingBpReferenceDecision,
    );
    expect(view(resolver).savedBpReferences?.bp.cardId).toBe('reference');
    for (const seat of [opponent, null]) {
      expect(view(seat).pendingBpReferenceDecision).toBeUndefined();
      expect(view(seat).savedBpReferences).toBeUndefined();
    }
    // A matching owner alone cannot authorize an identity from a hidden look.
    const hidden = structuredClone(G);
    hidden.activeResolution!.deckWindows!.private.exposedCardIds.push('still-private');
    hidden.activeResolution!.savedBpReferences!.bp.cardId = 'still-private';
    const masked = project({ G: hidden, ctx, playerID: resolver }).activeResolution!;
    expect(masked.pendingBpReferenceDecision).toBeUndefined();
    expect(masked.savedBpReferences).toBeUndefined();
    expect(
      abilityMoves.resolveNextAbility({ G, ctx, events }, view(resolver).resolutionDecision),
    ).toBeUndefined();
    expect(view(resolver).validTargets).toContain('enemy');
  });
  it.each([
    ['self', 'opponent'],
    ['opponent', 'self'],
    ['opponent', 'opponent'],
    ['opponent', undefined],
  ] as const)(
    'rejects cross-player Life owner %s viewer %s before extraction',
    (deckOwner, viewer) => {
      const action = { ...look, sourceZone: 'life', deckOwner, viewer } as const;
      const G = createTestGameState({ playerId: '0', playerTwoId: '1' });
      const before = structuredClone(G);
      expect(TopDeckActionSchema.safeParse(action).success).toBe(false);
      expect(lookAtTopDeckHandler(G, action, 'source', resolver)).toBe(0);
      expect(G).toEqual(before);
    },
  );
});

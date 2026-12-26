import { describe, expect, it } from 'vitest';
import { TopDeckActionSchema } from '../types/actions/deckWindow';
import { lookAtTopDeckHandler } from './actions/lookAtTopDeck';
import { createGame, redactPrivateDeckWindowState } from './createGame';
import { revealHandler } from './actions/reveal';
import { placeRemainingLookedCardsStep } from './effectResolver/deckWindow/placement';
import { createTestCtx, createTestGameState } from './test/factories';

const project = createGame({ playerOne: () => [], playerTwo: () => [] }).playerView!;
const seats = ['0', '1', null] as const;
const look = { type: 'lookAtTopDeck', lookId: 'first', visibility: 'look', count: 1 } as const;
function setup() {
  const G = createTestGameState({ playerId: '0', playerTwoId: '1' });
  G.playerField.deck = G.playerField.deck.slice(0, 1);
  G.playerTwoField.deck = G.playerTwoField.deck.slice(0, 1);
  G.playerField.deck[0].gameCardId = 'first-secret';
  G.playerTwoField.deck[0].gameCardId = 'second-secret';
  return G;
}

describe('private deck viewers', () => {
  it.each([undefined, 'self'] as const)(
    'defaults to the resolver even looking at another deck (%s)',
    (viewer) => {
      const G = setup();
      lookAtTopDeckHandler(G, { ...look, viewer, deckOwner: 'opponent' }, 'source', '1');
      expect(
        redactPrivateDeckWindowState(G, '1').activeResolution?.deckWindows?.first.cards[0]
          .gameCardId,
      ).toBe('first-secret');
      expect(
        redactPrivateDeckWindowState(G, '0').activeResolution?.deckWindows?.first,
      ).toBeUndefined();
    },
  );
  it('projects each window separately and hides history across a handoff', () => {
    const G = setup();
    lookAtTopDeckHandler(G, look, 'source', '0');
    lookAtTopDeckHandler(
      G,
      { ...look, lookId: 'second', viewer: 'opponent', deckOwner: 'opponent' },
      'source',
      '0',
    );
    const active = G.activeResolution!;
    active.validTargets = ['first-secret', 'second-secret'];
    active.savedActionResults = { previous: ['first-secret'] };
    const original = structuredClone(G);
    const views = seats.map((seat) => redactPrivateDeckWindowState(G, seat));
    for (const view of views) {
      expect(view.playerField).toBe(G.playerField);
      expect(view.playerTwoField).toBe(G.playerTwoField);
      expect(view.activeResolution?.deckWindows).not.toBe(active.deckWindows);
    }
    const [resolver, opponent, spectator] = views.map((view) => view.activeResolution!);
    expect(JSON.stringify(resolver)).not.toContain('second-secret');
    expect(resolver.deckWindows?.first).toBeDefined();
    expect(resolver.activeDeckWindowId).toBeUndefined();
    expect(JSON.stringify(opponent)).not.toContain('first-secret');
    expect(opponent.activeDeckWindowId).toBe('second');
    expect(opponent.deckWindows?.second.cards[0].gameCardId).toBe('second-secret');
    expect(opponent.validTargets).toEqual(['second-secret']);
    expect(JSON.stringify(spectator)).not.toContain('-secret');
    expect(G).toEqual(original);
  });
  it('keeps later resolver target prompts usable without leaking the completed look', () => {
    const G = setup();
    lookAtTopDeckHandler(G, { ...look, viewer: 'opponent', deckOwner: 'opponent' }, 'source', '0');
    const active = G.activeResolution!;
    active.deckWindows!.first.isComplete = true;
    active.validTargets = ['field-card', 'second-secret'];
    active.selectedTargets = ['field-card'];
    active.lastMovedCardId = 'second-secret';
    active.targetGroups = { previous: ['second-secret'] };
    const view = redactPrivateDeckWindowState(G, '0').activeResolution!;
    expect(view.validTargets).toEqual(['field-card']);
    expect(view.selectedTargets).toEqual(['field-card']);
    expect(JSON.stringify(view)).not.toContain('second-secret');
  });
  it('keeps the deck independent of the viewer and public reveals visible', () => {
    const G = setup();
    lookAtTopDeckHandler(G, { ...look, viewer: 'opponent' }, 'source', '1');
    expect(
      redactPrivateDeckWindowState(G, '0').activeResolution?.deckWindows?.first.cards[0].gameCardId,
    ).toBe('second-secret');
    lookAtTopDeckHandler(
      G,
      { ...look, lookId: 'public', visibility: 'reveal', deckOwner: 'opponent' },
      'source',
      '1',
    );
    expect(
      redactPrivateDeckWindowState(G, null).activeResolution?.deckWindows?.public.cards[0]
        .gameCardId,
    ).toBe('first-secret');
  });
  describe.each(['0', '1'])('full player view with resolver %s', (resolver) => {
    const opponent = resolver === '0' ? '1' : '0';
    const ctx = createTestCtx({ currentPlayer: opponent });
    it.each([
      ['self', 'opponent'],
      ['opponent', 'self'],
      ['opponent', undefined],
    ] as const)('keeps deck owner %s and viewer %s independent', (deckOwner, viewer) => {
      const G = setup();
      const owner = deckOwner === 'self' ? resolver : opponent;
      const allowed = viewer === 'opponent' ? opponent : resolver;
      const key = owner === '0' ? 'playerField' : 'playerTwoField';
      const card = G[key].deck[0];
      card.visibility = 'hidden';
      const secret = card.gameCardId;
      G[key].deck.unshift({ ...card, gameCardId: 'also-private' });
      const view = (playerID: string | null) => project({ G, ctx, playerID });
      function checkMasked() {
        for (const seat of seats) {
          const snapshot = JSON.stringify(view(seat));
          expect(snapshot).not.toContain(secret);
          expect(snapshot).not.toContain('also-private');
        }
      }
      checkMasked();
      lookAtTopDeckHandler(G, { ...look, count: 2, deckOwner, viewer }, 'source', resolver);
      for (const seat of seats) {
        const snapshot = view(seat);
        if (seat === allowed)
          expect(snapshot.activeResolution?.deckWindows?.first.exposedCardIds).toEqual([
            secret,
            'also-private',
          ]);
        else expect(JSON.stringify(snapshot)).not.toContain(secret);
      }
      const placed = placeRemainingLookedCardsStep(
        G,
        resolver,
        G.activeResolution!,
        {
          type: 'placeRemainingLookedCards',
          lookId: 'first',
          destination: 'top',
          orderMode: 'chooseOrder',
        },
        ['also-private', secret],
      );
      expect(placed).not.toBe('INVALID_MOVE');
      expect(G[key].deck).toHaveLength(2);
      G.activeResolution = undefined;
      checkMasked();
      G[key].deck[1].visibility = 'public';
      for (const seat of seats) expect(view(seat)[key].deck[1]).toEqual(G[key].deck[1]);
    });
    it('does not expose prior private results to the sole window viewer', () => {
      const G = setup();
      G.activeResolution = { playerId: resolver, sourceCardId: 'source' };
      const prior = (resolver === '0' ? G.playerField : G.playerTwoField).deck[0];
      revealHandler(
        G,
        {
          type: 'reveal',
          sourceZone: 'deck',
          destinationZone: 'deck',
          count: 1,
          isPublic: false,
          saveResultAs: 'prior',
        },
        'source',
        resolver,
        0,
      );
      const active = G.activeResolution!;
      expect(active.savedActionResults?.prior).toEqual([prior.gameCardId]);
      active.targetHistory = [[prior.gameCardId]];
      active.savedActionResultBps = { prior: { [prior.gameCardId]: 3000 } };
      active.revealedCards = [prior];
      active.lastMovedCardId = prior.gameCardId;
      lookAtTopDeckHandler(
        G,
        { ...look, viewer: 'opponent', deckOwner: 'opponent' },
        'source',
        resolver,
      );
      const current = active.deckWindows!.first.exposedCardIds[0];
      active.validTargets = [current, prior.gameCardId];
      for (const playerID of [opponent, null]) {
        const snapshot = project({ G, ctx, playerID });
        expect(JSON.stringify(snapshot)).not.toContain(prior.gameCardId);
        expect(snapshot.activeResolution?.savedActionResults).toBeUndefined();
        if (playerID === opponent) {
          expect(snapshot.activeResolution?.deckWindows?.first.cards[0].gameCardId).toBe(current);
          expect(snapshot.activeResolution?.validTargets).toEqual([current]);
        } else expect(JSON.stringify(snapshot)).not.toContain(current);
      }
      expect(active.savedActionResults?.prior).toEqual([prior.gameCardId]);
    });
  });
  it('rejects unknown viewers and exposing a blind pick to its chooser', () => {
    expect(TopDeckActionSchema.safeParse({ ...look, viewer: 'both' }).success).toBe(false);
    expect(
      TopDeckActionSchema.safeParse({
        ...look,
        viewer: 'opponent',
        chooser: 'opponentRandom',
        saveResultAs: 'picked',
      }).success,
    ).toBe(false);
  });
});

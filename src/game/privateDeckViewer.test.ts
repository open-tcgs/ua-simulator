import { describe, expect, it } from 'vitest';
import { TopDeckActionSchema } from '../types/actions/deckWindow';
import { lookAtTopDeckHandler } from './actions/lookAtTopDeck';
import { redactPrivateDeckWindowState } from './createGame';
import { redactPrivateLookRemainders } from './privateLookView';
import { createTestGameState } from './test/factories';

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
    const view = (id: string | null) => redactPrivateDeckWindowState(G, id).activeResolution!;
    expect(JSON.stringify(view('0'))).not.toContain('second-secret');
    expect(view('0').deckWindows?.first).toBeDefined();
    expect(view('0').activeDeckWindowId).toBeUndefined();
    expect(JSON.stringify(view('1'))).not.toContain('first-secret');
    expect(view('1').activeDeckWindowId).toBe('second');
    expect(view('1').deckWindows?.second.cards[0].gameCardId).toBe('second-secret');
    expect(view('1').validTargets).toEqual(['second-secret']);
    expect(JSON.stringify(view(null))).not.toContain('-secret');
    expect(active.savedActionResults.previous).toEqual(['first-secret']);
    expect(Object.keys(active.deckWindows!)).toHaveLength(2);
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
  it.each([undefined, 'self', 'opponent'] as const)(
    'hides opposing decks before the look and returned cards after the source leaves (%s)',
    (viewer) => {
      const G = setup();
      const action = { ...look, viewer, deckOwner: 'opponent' } as const;
      G.playerField.frontLine.push({
        ...G.playerField.deck[0],
        gameCardId: 'source',
        abilities: [{ id: 'ability', timing: 'activateMain', actions: [action] }],
      });
      expect(redactPrivateLookRemainders(G, '0').playerTwoField.deck[0].gameCardId).not.toBe(
        'second-secret',
      );
      expect(redactPrivateLookRemainders(G, '1').playerField.deck[0].gameCardId).not.toBe(
        'first-secret',
      );
      lookAtTopDeckHandler(G, action, 'source', '0');
      G.playerTwoField.deck.push(...G.activeResolution!.deckWindows!.first.cards);
      G.playerField.frontLine = [];
      G.activeResolution = undefined;
      expect(redactPrivateLookRemainders(G, '0').playerTwoField.deck[0].gameCardId).not.toBe(
        'second-secret',
      );
      expect(redactPrivateLookRemainders(G, '1').playerTwoField.deck[0].gameCardId).toBe(
        'second-secret',
      );
    },
  );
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

import type { GameState } from '../types/gameState/state';
import type { Card as HiddenCard } from '../types/card/publicTypes';
import { clearPrivateWindowHandEntry } from './movement/cardStorage';

export function hiddenCardBack(index: number, zone?: string): HiddenCard {
  return {
    gameCardId: 'hidden-' + (zone ? zone + '-' : '') + index,
    visibility: 'hidden',
    cardNumber: 'hidden',
    name: 'Face-down card',
    color: 'yellow',
    rarity: 'C',
    type: 'character',
    power: null,
    damage: null,
    energyGeneration: 0,
    apCost: 0,
    requiredEnergy: 0,
    affinities: '',
    abilities: [],
    cardsUnder: [],
    keywords: {},
    tempKeywords: {},
    tempBP: 0,
    restForDuration: 0,
    canMoveToFrontLine: false,
    raidTargets: [],
  };
}

// Deck order is private even to the deck owner. No earlier snapshot may
// reveal what a later ability, including a modal or granted one, will inspect.
export function redactOrderedDecks(G: GameState): GameState {
  const view = { ...G };
  // Old snapshots may still carry the server's private remainder list.
  delete view.privateLookRemainders;
  for (const key of ['playerField', 'playerTwoField'] as const) {
    const field = G[key];
    view[key] = {
      ...field,
      deck: field.deck.map((card, i) =>
        card.visibility === 'public' ? card : hiddenCardBack(i, key),
      ),
    };
  }
  return view;
}

export function redactPrivateWindowHandSelections(G: GameState, viewer: string | null): GameState {
  let state = G;
  const owners = { playerField: G.playerId ?? '0', playerTwoField: G.playerTwoId ?? '1' };
  for (const key of ['playerField', 'playerTwoField'] as const) {
    const field = G[key];
    if (!field.hand.some((card) => card.privateWindowHandEntry)) continue;
    const isOwner = viewer === owners[key];
    const hand = field.hand.map((card, i) =>
      card.privateWindowHandEntry && !isOwner && card.visibility !== 'public'
        ? hiddenCardBack(i, 'hand')
        : clearPrivateWindowHandEntry(card),
    );
    state = { ...state, [key]: { ...field, hand } };
  }
  const history = G.turnHistory;
  const events = history.events.filter(
    (event) =>
      event.type !== 'movedToZone' || !event.privateWindowHandEntry || event.playerId === viewer,
  );
  return events.length === history.events.length
    ? state
    : { ...state, turnHistory: { ...history, events } };
}

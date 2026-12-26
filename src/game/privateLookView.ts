import type { GameState } from '../types/gameState/state';
import type { CardInstance } from './atoms/runtimeCard';

export function hiddenCardBack(index: number, zone?: string): CardInstance {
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

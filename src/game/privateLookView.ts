import { getPrintedAbilities } from './selectors/cardDefinitionResolver';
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

function hasPrivateLook(card: CardInstance, kind: 'shared' | 'blind') {
  return getPrintedAbilities(card).some(
    (ability) =>
      'actions' in ability &&
      ability.actions?.some(
        (action) =>
          action.type === 'lookAtTopDeck' &&
          (kind === 'blind'
            ? action.chooser === 'opponentRandom'
            : action.visibility === 'look' &&
              (action.viewer === 'opponent' || action.deckOwner === 'opponent')),
      ),
  );
}

function fieldOwner(G: GameState, key: 'playerField' | 'playerTwoField') {
  return key === 'playerField' ? (G.playerId ?? '0') : (G.playerTwoId ?? '1');
}

// A private window disappears after ordering. Do not subsequently serialize
// those same cards and their chosen order through the opponent's deck array.
export function redactPrivateLookRemainders(G: GameState, viewer: string | null): GameState {
  const hidden = new Set(G.privateLookRemainders);
  let state = G;
  if ('privateLookRemainders' in G) {
    state = { ...G };
    delete state.privateLookRemainders;
  }
  // Either side can supply an effect that opens private windows for both decks.
  // Mask earlier snapshots too, before cards are extracted into the windows.
  const sharedLook = [G.playerField, G.playerTwoField].some((field) =>
    [field.hand, field.frontLine, field.energyLine, field.deck, field.life].some((zone) =>
      zone.some((card) => hasPrivateLook(card, 'shared')),
    ),
  );
  for (const key of ['playerField', 'playerTwoField'] as const) {
    if (viewer === fieldOwner(G, key)) continue;
    const field = G[key];
    // Protect the incoming window too. Never send an ordered deck in an
    // earlier snapshot while the blind pick is still available.
    const protectDeck =
      sharedLook ||
      [field.hand, field.frontLine, field.energyLine, field.deck, field.life].some((zone) =>
        zone.some((card) => hasPrivateLook(card, 'blind')),
      );
    if (!protectDeck && !hidden.size) continue;
    if (state === G) state = { ...G };
    state[key] = {
      ...field,
      deck: field.deck.map((card, i) =>
        (protectDeck || hidden.has(card.gameCardId)) && card.visibility !== 'public'
          ? hiddenCardBack(i)
          : card,
      ),
    };
  }
  return state;
}

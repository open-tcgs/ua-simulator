import { GameState, Field, Card, Events, INVALID_MOVE } from '@core-types';
import { getPlayerField, updateEnergyAvailable } from '../effectResolver';
import { newCombatState } from '../atoms';
import { syncAllPassiveFieldEffects } from '../effectResolver/passiveFieldEffects/sync';
import { setCardVisibilityForZone, setCardVisibilityPublic } from '../visibility';

/**
 * Atomic Layer: Pure state transformers (no ctx)
 */
export type CardZone =
  | 'frontLine'
  | 'energyLine'
  | 'hand'
  | 'deck'
  | 'life'
  | 'sidelined'
  | 'removal';

export interface SpawnCardPayload {
  cardKey?: string;
  card?: Card;
  zone: CardZone;
  playerId: string;
}

export interface ReplaceLifeCardPayload {
  card: Card;
  lifeIndex: number;
  playerId: string;
}

export const spawnCardToZone = (field: Field, card: Card, zone: CardZone) => {
  field[zone].push(
    zone === 'sidelined' || zone === 'removal' ? setCardVisibilityPublic(card) : card,
  );
};

export const replaceLifeCardAtIndex = (field: Field, card: Card, lifeIndex: number) => {
  if (!Number.isInteger(lifeIndex) || lifeIndex < 0 || lifeIndex >= field.life.length) {
    return false;
  }

  const replacedCard = field.life[lifeIndex];
  field.life[lifeIndex] = setCardVisibilityForZone(card, 'life');
  field.sidelined.push(setCardVisibilityPublic(replacedCard));
  return true;
};

export const setResourceValue = (
  G: GameState,
  field: Field,
  playerId: string,
  resource: 'life' | 'apAvailable' | 'energyAvailable',
  value: number,
) => {
  if (resource === 'life') {
    const currentLife = field.life.length;
    if (value > currentLife) {
      const toAdd = value - currentLife;
      const cards = field.deck.splice(0, toAdd);
      field.life.push(...cards);
    } else if (value < currentLife) {
      field.life.splice(0, currentLife - value);
    }
  } else if (resource === 'apAvailable') {
    field.apAvailable = value;
    // Sync apLine for gameplay consistency
    field.apLine.forEach((apCard, index) => {
      if (index < value) {
        apCard.isAvailable = true;
        apCard.isUsed = false;
      } else {
        apCard.isUsed = true; // Use up cards to match lower AP
      }
    });
  } else if (resource === 'energyAvailable') {
    // Force override energy (might be reset by updateEnergyAvailable)
    field.energyAvailable = value;
  }
};

/**
 * Orchestration Layer: Moves object
 * Matches boardgame.io signature: ({ G, ctx, events }, ...args)
 */
export const debugMoves = {
  spawnCard: ({ G }: { G: GameState }, { card, cardKey, zone, playerId }: SpawnCardPayload) => {
    const fallbackId = cardKey ? `debug-${cardKey}-${Date.now()}` : undefined;
    const cardToSpawn =
      card ??
      (cardKey && fallbackId
        ? ({
            cardNumber: cardKey,
            name: cardKey,
            type: 'character',
            color: 'blue',
            requiredEnergy: 0,
            bp: 0,
            apCost: 0,
            abilities: [],
            gameCardId: fallbackId,
            instanceId: fallbackId,
            visibility: 'public',
          } as unknown as Card)
        : undefined);

    if (!cardToSpawn) return INVALID_MOVE;

    const field = getPlayerField(G, playerId);
    spawnCardToZone(field, cardToSpawn, zone);
    if (zone === 'energyLine' || zone === 'frontLine') {
      updateEnergyAvailable(G, field, playerId);
    }
  },
  replaceLifeCard: (
    { G }: { G: GameState },
    { card, lifeIndex, playerId }: ReplaceLifeCardPayload,
  ) => {
    const field = getPlayerField(G, playerId);
    if (!replaceLifeCardAtIndex(field, card, lifeIndex)) {
      return INVALID_MOVE;
    }
  },
  updateResource: (
    { G }: { G: GameState },
    {
      resource,
      value,
      playerId,
    }: { resource: 'life' | 'apAvailable' | 'energyAvailable'; value: number; playerId: string },
  ) => {
    const field = getPlayerField(G, playerId);
    setResourceValue(G, field, playerId, resource, value);
  },
  loadDeck: ({ G }: { G: GameState }, { deck, playerId }: { deck: Card[]; playerId: string }) => {
    const field = getPlayerField(G, playerId);

    // Replace the deck
    field.deck = [...deck];

    // Clear field zones
    field.frontLine = [];
    field.energyLine = [];
    field.sidelined = [];
    field.removal = [];

    // Draw initial hand (7 cards)
    field.hand = field.deck.splice(0, 7);

    // Draw life (7 cards)
    field.life = field.deck.splice(0, 7);

    // Reset resources
    field.apAvailable = 0;
    field.energyAvailable = 0;

    // Sync apLine
    field.apLine.forEach((apCard) => {
      apCard.isAvailable = true;
      apCard.isUsed = false;
    });

    // Update energy availability based on (now empty) lines
    updateEnergyAvailable(G, field, playerId);
  },
  forcePlayPhase: ({ events }: { events: Events }) => {
    events.setPhase('play');
  },
  forceStage: ({ G, events }: { G: GameState; events: Events }, stage: GameState['stage']) => {
    G.stage = stage;
    if (stage) {
      events.setStage(stage);
    }
  },
  clearStuckState: ({ G, events }: { G: GameState; events?: Events }) => {
    G.activeResolution = undefined;
    G.pendingAbilities = [];
    G.triggerBuffer = [];
    G.suspendedTriggerBuffer = undefined;
    G.combatState = newCombatState();
    G.targetLife = false;
    G.targetUnit = false;
    G.stage = 'main';
    if (events?.setStage) {
      events.setStage('main');
    }
  },
  setGameState: ({ G }: { G: GameState }, state: Partial<GameState>) => {
    // Deep merge fields if present to avoid wiping out properties like deck when overriding life
    if (state.playerField) {
      G.playerField = { ...G.playerField, ...state.playerField };
    }
    if (state.playerTwoField) {
      G.playerTwoField = { ...G.playerTwoField, ...state.playerTwoField };
    }
    // Merge everything else
    Object.assign(G, { ...state, playerField: G.playerField, playerTwoField: G.playerTwoField });
    syncAllPassiveFieldEffects(G);
  },
  debugForceEndTurn: ({ events }: { events: Events }) => {
    events.endTurn();
  },
};

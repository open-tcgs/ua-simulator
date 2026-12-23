import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import type { GameState } from '../../../types/gameState/state';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { cardAccess } from './cardAccess';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { getZoneCards } from './getZoneCards';

describe('card access', () => {
  it('reads the existing serialized game state without adding or changing fields', () => {
    const state = createTestGameState({
      playerField: createTestField({
        hand: [createTestCard({ gameCardId: 'mine' })],
        deck: [createTestCard({ gameCardId: 'top' }), createTestCard({ gameCardId: 'bottom' })],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'opponent-life' })],
      }),
    });

    const serialized = JSON.stringify(state);
    const restored = JSON.parse(serialized) as GameState;
    const mine = restored.playerField.hand[0];
    expect(cardAccess.getCard(restored, 'mine')).toBe(mine);
    expect(findCardById(restored, 'mine')).toBe(mine);
    expect(cardAccess.getLocation(restored, 'mine')).toEqual({
      playerId: '0',
      zone: 'hand',
      index: 0,
    });
    expect(cardAccess.getLocation(restored, 'opponent-life')).toEqual({
      playerId: '1',
      zone: 'life',
      index: 0,
    });
    expect(cardAccess.getCards(restored, '0', 'deck')).toBe(restored.playerField.deck);
    expect(cardAccess.getCards(restored, '1', 'life')).toBe(restored.playerTwoField.life);
    expect(getZoneCards(restored.playerField, 'hand')).toBe(restored.playerField.hand);
    expect(getZoneCards(restored.playerField, 'unknown')).toEqual([]);
    expect(cardAccess.getLocation(restored, 'missing')).toBeNull();
    expect(cardAccess.getCard(restored, 'missing')).toBeNull();
    expect(findCardContainer(restored, 'missing')).toBeNull();
    expect(JSON.stringify(restored)).toBe(serialized);
  });

  it('prevents replacing public methods while preserving authoritative lookups', () => {
    const card = createTestCard({ gameCardId: 'authoritative' });
    const state = createTestGameState({
      playerField: createTestField({ hand: [card] }),
      playerTwoField: createTestField(),
    });

    expect(Object.isFrozen(cardAccess)).toBe(true);
    for (const method of Object.keys(cardAccess)) {
      const original = Reflect.get(cardAccess, method);
      expect(Reflect.set(cardAccess, method, () => null)).toBe(false);
      expect(Reflect.defineProperty(cardAccess, method, { value: () => [] })).toBe(false);
      expect(Reflect.get(cardAccess, method)).toBe(original);
    }
    expect(findCardById(state, 'authoritative')).toBe(card);
    expect(findCardContainer(state, 'authoritative')?.container).toBe(state.playerField.hand);
    expect(getZoneCards(state.playerField, 'hand')).toBe(state.playerField.hand);
  });

  it('rejects unknown and inherited zone names at runtime', () => {
    const field = createTestField();
    expect(getZoneCards(field, 'unknown')).toEqual([]);
    expect(getZoneCards(field, 'toString')).toEqual([]);
    expect(getZoneCards(field, '__proto__')).toEqual([]);
    // @ts-expect-error The new accessor accepts only FieldZone values.
    expect(cardAccess.getFieldCards(field, 'toString')).toEqual([]);
    // @ts-expect-error Untyped callers still receive the same safe fallback.
    expect(cardAccess.getFieldCards(field, '__proto__')).toEqual([]);
  });

  it('uses current draft locations and returns live card and container references', () => {
    const state = createTestGameState({
      playerField: createTestField({
        hand: [createTestCard({ gameCardId: 'moving' })],
        energyLine: [createTestCard({ gameCardId: 'existing' })],
      }),
      playerTwoField: createTestField(),
    });

    const next = produce(state, (draft) => {
      expect(cardAccess.getLocation(draft, 'moving')?.zone).toBe('hand');
      const [moving] = draft.playerField.hand.splice(0, 1);
      draft.playerField.energyLine.push(moving);
      expect(cardAccess.getLocation(draft, 'moving')).toEqual({
        playerId: '0',
        zone: 'energyLine',
        index: 1,
      });
      const card = cardAccess.getCard(draft, 'moving');
      expect(card).toBe(draft.playerField.energyLine[1]);
      if (card) card.tempBP = 500;
      const legacyContainer = findCardContainer(draft, 'moving');
      expect(legacyContainer?.container).toBe(draft.playerField.energyLine);
      legacyContainer?.container.splice(0, 1);

      expect(cardAccess.getLocation(draft, 'moving')?.index).toBe(0);
      expect(cardAccess.getCard(draft, 'existing')).toBeNull();
    });
    expect(next.playerField.energyLine[0].tempBP).toBe(500);
    expect(cardAccess.getLocation(state, 'moving')?.zone).toBe('hand');
    expect(cardAccess.getLocation(next, 'moving')?.zone).toBe('energyLine');
  });

  it('locates attachments, resolution cards, deck windows and revealed cards', () => {
    const under = createTestCard({ gameCardId: 'under' });
    const host = createTestCard({ gameCardId: 'host', cardsUnder: [under] });
    const resolving = createTestCard({ gameCardId: 'resolving' });
    const window = createTestCard({ gameCardId: 'window' });
    const revealed = createTestCard({ gameCardId: 'revealed' });
    const state = createTestGameState({
      playerField: createTestField({ frontLine: [host] }),
      playerTwoField: createTestField(),
      resolution: [resolving],
      activeResolution: {
        playerId: '1',
        sourceCardId: 'resolving',
        revealedCards: [revealed],
        deckWindows: {
          window: {
            lookId: 'window',
            deckOwnerId: '0',
            visibility: 'look',
            sourceZone: 'deck',
            cards: [window],
            exposedCardIds: ['window'],
            selectedCards: [],
            selectedCardIds: [],
            selectedCount: 0,
            remainingCardIds: ['window'],
            orderedBucketResults: [],
          },
        },
      },
    });
    expect(cardAccess.getCard(state, 'under')).toBe(under);
    expect(cardAccess.getLocation(state, 'under')).toEqual({
      zone: 'under',
      playerId: '0',
      index: 0,
      parentCardId: 'host',
    });
    expect(cardAccess.getLocation(state, 'resolving')).toEqual({
      zone: 'resolution',
      playerId: '1',
      index: 0,
    });
    expect(cardAccess.getLocation(state, 'window')).toEqual({
      zone: 'deckWindow',
      playerId: '0',
      index: 0,
    });
    expect(cardAccess.getLocation(state, 'revealed')).toEqual({
      zone: 'revealed',
      playerId: '1',
      index: 0,
    });
  });

  it('preserves lookup precedence when legacy state contains duplicate identifiers', () => {
    const front = createTestCard({ gameCardId: 'duplicate', name: 'front' });
    const hand = createTestCard({ gameCardId: 'duplicate', name: 'hand' });
    const state = createTestGameState({
      playerField: createTestField({ frontLine: [front], hand: [hand] }),
      playerTwoField: createTestField(),
    });
    expect(cardAccess.getCard(state, 'duplicate')).toBe(front);
    expect(cardAccess.getLocation(state, 'duplicate')?.zone).toBe('frontLine');
  });
});

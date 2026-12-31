import { describe, it, expect } from 'vitest';
import { createTestGameState, createTestCard, createTestCardCondition } from '../../test/factories';
import { executeMovement } from '../../movement/movement';
import { resolveDynamicBp } from '../queries/resolveDynamicBp';
import { lastMovedCardMatchHandler } from './lastMovedCardMatch';

describe('lastMovedCardMatchHandler', () => {
  it.each(['frontLine', 'energyLine'] as const)(
    'uses live energy after returning to the %s without the previous aura',
    (zone) => {
      const G = createTestGameState({
        activeResolution: { playerId: '0', phase: 'ITERATING_ACTIONS' },
      });
      const card = createTestCard({ gameCardId: 'guard', requiredEnergy: 4 });
      const aura = createTestCard({
        gameCardId: 'provider',
        abilities: [
          {
            id: 'discount',
            timing: 'continuous',
            actions: [{ type: 'reduceRequiredEnergy', target: 'all', amount: 1 }],
          },
        ],
      });
      G.playerField.frontLine = [card, aura];
      const matches = () =>
        lastMovedCardMatchHandler(
          G,
          { type: 'lastMovedCardMatch', restrictions: { effectiveRequiredEnergyMax: 3 } },
          'effect',
          '0',
        );
      const bp = () =>
        resolveDynamicBp(G, '0', {
          source: 'lastMovedCard',
          attribute: 'requiredEnergy',
          multiplier: 1000,
        });
      const cause = { category: 'ability' as const, sourceCardId: 'effect' };
      executeMovement(G, { cardId: 'guard', destination: { zone: 'hand' }, cause });
      expect(matches()).toBe(true);
      expect(bp()).toBe(3000);
      executeMovement(G, { cardId: 'provider', destination: { zone: 'hand' }, cause });
      executeMovement(G, { cardId: 'guard', destination: { zone }, cause });
      expect(G.activeResolution?.lastMovedCardId).toBe('guard');
      expect(G.activeResolution?.lastMovedCardCurrentRequiredEnergy).toBeUndefined();
      expect.soft(matches()).toBe(false);
      expect(bp()).toBe(4000);
    },
  );

  it('should find and match a card in G.resolution', () => {
    const targetCard = createTestCard({ gameCardId: 'target-id', type: 'event' });
    const G = createTestGameState({
      resolution: [targetCard],
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        lastMovedCardId: 'target-id',
      },
    });

    const condition = createTestCardCondition({
      type: 'lastMovedCardMatch',
      restrictions: { type: 'event' },
    });

    const result = lastMovedCardMatchHandler(G, condition, 'source-id', '0');
    expect(result).toBe(true);
  });

  it('should find and match a card in an active deck window', () => {
    const target = createTestCard({
      gameCardId: 'target-id',
      type: 'character',
      color: 'green',
    });
    const G = createTestGameState();
    G.activeResolution = {
      lastMovedCardId: 'target-id',
      deckWindows: {
        'look-1': {
          lookId: 'look-1',
          visibility: 'reveal',
          sourceZone: 'deck',
          cards: [target],
          exposedCardIds: ['target-id'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['target-id'],
          orderedBucketResults: [],
        },
      },
    };

    const result = lastMovedCardMatchHandler(
      G,
      { type: 'lastMovedCardMatch', restrictions: { color: ['green'], type: 'character' } },
      'source-id',
      '0',
    );

    expect(result).toBe(true);
  });

  it('matches base required energy without applying current energy reductions', () => {
    const targetCard = createTestCard({ gameCardId: 'target-id', requiredEnergy: 6 });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [targetCard],
      },
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        lastMovedCardId: 'target-id',
      },
    });

    const condition = {
      type: 'lastMovedCardMatch' as const,
      baseRequiredEnergyMin: 6,
    };

    expect(lastMovedCardMatchHandler(G, condition, 'source-id', '0')).toBe(true);
    expect(
      lastMovedCardMatchHandler(G, { ...condition, baseRequiredEnergyMin: 7 }, 'source-id', '0'),
    ).toBe(false);
  });

  it('should find and match a card in life', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-id',
      type: 'character',
      color: 'green',
    });
    const G = createTestGameState({
      playerTwoField: {
        ...createTestGameState().playerTwoField,
        life: [targetCard],
      },
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        lastMovedCardId: 'target-id',
      },
    });

    const condition = createTestCardCondition({
      type: 'lastMovedCardMatch',
      restrictions: { color: ['green'], type: 'character' },
    });

    const result = lastMovedCardMatchHandler(G, condition, 'source-id', '0');
    expect(result).toBe(true);
  });

  it('should return false if card in resolution does not match restrictions', () => {
    const targetCard = createTestCard({ gameCardId: 'target-id', type: 'character' });
    const G = createTestGameState({
      resolution: [targetCard],
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        lastMovedCardId: 'target-id',
      },
    });

    const condition = createTestCardCondition({
      type: 'lastMovedCardMatch',
      restrictions: { type: 'event' },
    });

    const result = lastMovedCardMatchHandler(G, condition, 'source-id', '0');
    expect(result).toBe(false);
  });

  it('should return false if lastMovedCardId is not in any zone', () => {
    const G = createTestGameState({
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        lastMovedCardId: 'missing-id',
      },
    });

    const condition = createTestCardCondition({
      type: 'lastMovedCardMatch',
      restrictions: { type: 'event' },
    });

    const result = lastMovedCardMatchHandler(G, condition, 'source-id', '0');
    expect(result).toBe(false);
  });

  it('matches against draw-time visibility snapshots even after the card becomes private in hand', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-id',
      type: 'character',
      visibility: 'private',
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [targetCard],
      },
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        lastMovedCardId: 'target-id',
        lastMovedCardSourceZone: 'deck',
        lastMovedCardSourceVisibility: 'hidden',
      },
    });

    const condition = createTestCardCondition({
      type: 'lastMovedCardMatch',
      restrictions: { visibility: 'hidden' },
    });

    const result = lastMovedCardMatchHandler(G, condition, 'source-id', '0');
    expect(result).toBe(true);
  });

  it('does not match when the stored draw-time visibility differs', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-id',
      type: 'character',
      visibility: 'private',
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [targetCard],
      },
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        lastMovedCardId: 'target-id',
        lastMovedCardSourceZone: 'deck',
        lastMovedCardSourceVisibility: 'public',
      },
    });

    const condition = createTestCardCondition({
      type: 'lastMovedCardMatch',
      restrictions: { visibility: 'hidden' },
    });

    const result = lastMovedCardMatchHandler(G, condition, 'source-id', '0');
    expect(result).toBe(false);
  });

  it('matches against lastMovedCardCurrentRequiredEnergy when checking energy restrictions', () => {
    const targetCard = createTestCard({
      gameCardId: 'target-id',
      type: 'character',
      requiredEnergy: 3,
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        sidelined: [targetCard],
      },
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        lastMovedCardId: 'target-id',
        lastMovedCardCurrentRequiredEnergy: 5,
      },
    });

    const condition = createTestCardCondition({
      type: 'lastMovedCardMatch',
      restrictions: { energyMin: 5 },
    });

    expect(lastMovedCardMatchHandler(G, condition, 'source-id', '0')).toBe(true);
  });
});

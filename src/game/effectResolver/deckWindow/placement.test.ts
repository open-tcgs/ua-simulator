import { describe, expect, it } from 'vitest';
import { GameEvent, INVALID_MOVE } from '@core-types';
import { moveCardToZone, placeRemainingLookedCardsStep } from './placement';
import { createTestAbility, createTestCard, createTestGameState } from '../../test/factories';

describe('deck window placement', () => {
  it.each(['deck', 'life'] as const)(
    'keeps the origin and ability cause of a move from %s to hand',
    (sourceZone) => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'looked' });
      const ability = createTestAbility({ id: 'add-card', timing: 'onPlayed' });
      G.activeResolution = { playerId: '0', sourceCardId: 'source', ability };

      expect(moveCardToZone(G, '0', card, 'hand', 'source', undefined, { sourceZone })).toBe(true);
      expect(G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'movedToZone',
          cardId: 'looked',
          from: sourceZone,
          to: 'hand',
          zoneChangeCause: {
            category: 'ability',
            sourceCardId: 'source',
            sourcePlayerId: '0',
            sourceAbilityId: 'add-card',
            timing: 'onPlayed',
          },
        }),
      );
    },
  );

  it('keeps the legacy reveal side effect for existing hand placements', () => {
    const G = createTestGameState();
    const lookedCard = createTestCard({ gameCardId: 'looked-hand-legacy', visibility: 'private' });

    moveCardToZone(G, '0', lookedCard, 'hand', 'source-card');

    expect(G.lastPublicReveal).toMatchObject({
      cardId: 'looked-hand-legacy',
      sourceCardId: 'source-card',
    });
    expect(G.turnHistory.events.filter((event) => event.type === 'reveal')).toHaveLength(1);
  });

  it('can suppress only the legacy hand reveal side effect for selected private windows', () => {
    const G = createTestGameState();
    const lookedCard = createTestCard({
      gameCardId: 'looked-hand-suppressed',
      visibility: 'private',
    });

    moveCardToZone(G, '0', lookedCard, 'hand', 'source-card', undefined, {
      suppressHandReveal: true,
    });

    expect(G.playerField.hand).toContainEqual(
      expect.objectContaining({ gameCardId: 'looked-hand-suppressed', visibility: 'private' }),
    );
    expect(G.lastPublicReveal).toBeUndefined();
    expect(G.turnHistory.events.filter((event) => event.type === 'reveal')).toEqual([]);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'movedToZone',
        cardId: 'looked-hand-suppressed',
        to: 'hand',
      }),
    );
  });

  it('blocks a life-origin looked card from sideline using the window source zone', () => {
    const G = createTestGameState();
    const lookedCard = createTestCard({ gameCardId: 'looked-life', visibility: 'private' });
    G.fieldEffects.push({
      type: 'movementRestriction',
      sourceZone: 'life',
      destinationZone: 'sidelined',
      targetPlayer: 'self',
      sourceCardId: 'lock-source',
      playerId: '0',
      scope: 'ownAbility',
      duration: 'turn',
    });

    expect(
      moveCardToZone(G, '0', lookedCard, 'sidelined', 'source-card', undefined, {
        sourceZone: 'life',
        sourcePlayerId: '0',
      }),
    ).toBe(false);
    expect(G.playerField.sidelined).not.toContain(lookedCard);
  });

  it('excludes blocked life-origin cards from place-remaining saved results', () => {
    const lookedCard = createTestCard({ gameCardId: 'saved-life', visibility: 'private' });
    const G = createTestGameState();
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source',
      actionIndex: 0,
      ability: createTestAbility({
        actions: [
          {
            type: 'placeRemainingLookedCards',
            lookId: 'life-save',
            destination: 'sidelined',
            saveResultAs: 'saved-life',
            orderMode: 'keep',
          } as never,
          { type: 'draw', count: 1 } as never,
        ],
      }),
      deckWindows: {
        'life-save': {
          lookId: 'life-save',
          deckOwnerId: '0',
          visibility: 'look',
          sourceZone: 'life',
          cards: [lookedCard],
          exposedCardIds: [lookedCard.gameCardId],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: [lookedCard.gameCardId],
          orderedBucketResults: [],
        },
      },
    };
    G.fieldEffects.push({
      type: 'movementRestriction',
      sourceZone: 'life',
      destinationZone: 'sidelined',
      targetPlayer: 'self',
      sourceCardId: 'lock-source',
      playerId: '0',
      scope: 'ownAbility',
      duration: 'turn',
    });
    const action = {
      type: 'placeRemainingLookedCards',
      lookId: 'life-save',
      destination: 'sidelined',
      saveResultAs: 'saved-life',
      orderMode: 'keep',
    } as never;

    expect(placeRemainingLookedCardsStep(G, '0', G.activeResolution!, action, [])).toEqual({
      selectionCount: 0,
    });
    expect(G.activeResolution?.savedActionResults?.['saved-life']).toEqual([]);
    expect(G.playerField.life.map((card) => card.gameCardId)).toEqual(['saved-life']);
  });

  it('makes cards public when a looked card enters sideline or removal', () => {
    const G = createTestGameState();
    const sidelinedCard = createTestCard({
      gameCardId: 'looked-sidelined',
      visibility: 'private',
    });
    const removedCard = createTestCard({ gameCardId: 'looked-removal', visibility: 'hidden' });

    moveCardToZone(G, '0', sidelinedCard, 'sidelined', 'source-card');
    moveCardToZone(G, '0', removedCard, 'removal', 'source-card');

    expect(G.playerField.sidelined).toContainEqual(
      expect.objectContaining({ gameCardId: sidelinedCard.gameCardId, visibility: 'public' }),
    );
    expect(G.playerField.removal).toContainEqual(
      expect.objectContaining({ gameCardId: removedCard.gameCardId, visibility: 'public' }),
    );
  });

  it('rejects prohibited looked-card Energy Line placement without emitting a movement event', () => {
    const G = createTestGameState();
    const lookedCard = createTestCard({
      gameCardId: 'looked-no-energy',
      prohibitedFieldEntryZones: ['energyLine'],
      visibility: 'private',
    });

    expect(moveCardToZone(G, '0', lookedCard, 'energyLine', 'source-card')).toBe(false);
    expect(G.playerField.energyLine).toEqual([]);
    expect(G.turnHistory.events).toEqual([]);
  });

  it('returns a rejected looked-card Energy Line placement to deck instead of dropping it', () => {
    const G = createTestGameState();
    const lookedCard = createTestCard({
      gameCardId: 'looked-returned-to-deck',
      prohibitedFieldEntryZones: ['energyLine'],
      visibility: 'private',
    });
    const activeResolution: NonNullable<typeof G.activeResolution> = {
      playerId: '0',
      sourceCardId: 'source-card',
      actionIndex: 0,
      ability: createTestAbility({
        actions: [
          {
            type: 'placeRemainingLookedCards',
            lookId: 'no-energy-look',
            destination: 'energyLine',
            orderMode: 'keep',
          } as never,
        ],
      }),
      activeDeckWindowId: 'no-energy-look',
      deckWindows: {
        'no-energy-look': {
          lookId: 'no-energy-look',
          visibility: 'look',
          sourceZone: 'deck',
          cards: [lookedCard],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: [lookedCard.gameCardId],
          exposedCardIds: [lookedCard.gameCardId],
          orderedBucketResults: [],
        },
      },
    };
    G.activeResolution = activeResolution;

    const result = placeRemainingLookedCardsStep(
      G,
      '0',
      activeResolution,
      activeResolution.ability!.actions[0]!,
      [lookedCard.gameCardId],
    );

    expect(result).toEqual({ selectionCount: 0 });
    expect(G.playerField.energyLine).toEqual([]);
    expect(G.playerField.deck).toContainEqual(
      expect.objectContaining({ gameCardId: lookedCard.gameCardId }),
    );
    expect(G.turnHistory.events).toEqual([]);
  });

  it('restores remainder cards to life hidden in the submitted order', () => {
    const first = createTestCard({ gameCardId: 'life-a', visibility: 'private' });
    const second = createTestCard({ gameCardId: 'life-b', visibility: 'private' });

    const G = createTestGameState();
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source',
      actionIndex: 0,
      ability: createTestAbility({
        actions: [
          {
            type: 'placeRemainingLookedCards',
            lookId: 'life-look-1',
            destination: 'life',
            orderMode: 'chooseOrder',
          } as never,
        ],
      }),
      activeDeckWindowId: 'life-look-1',
      deckWindows: {
        'life-look-1': {
          lookId: 'life-look-1',
          deckOwnerId: '0',
          visibility: 'look',
          sourceZone: 'life',
          cards: [first, second],
          exposedCardIds: ['life-a', 'life-b'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['life-a', 'life-b'],
          orderedBucketResults: [],
        },
      },
    };

    const result = placeRemainingLookedCardsStep(
      G,
      '0',
      G.activeResolution,
      G.activeResolution.ability!.actions[0]!,
      ['life-b', 'life-a'],
    );

    expect(result).toEqual({ selectionCount: 0 });
    expect(G.playerField.life.map((card) => card.gameCardId)).toEqual(['life-b', 'life-a']);
    expect(G.playerField.life.every((card) => card.visibility === 'hidden')).toBe(true);
    expect(
      G.playerField.deck.filter(
        (card) => card.gameCardId === 'life-a' || card.gameCardId === 'life-b',
      ),
    ).toEqual([]);
    expect(G.lastPublicReveal).toBeUndefined();
  });

  it('rejects a life order that is not a full permutation', () => {
    const first = createTestCard({ gameCardId: 'life-a' });
    const second = createTestCard({ gameCardId: 'life-b' });

    const G = createTestGameState();
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source',
      actionIndex: 0,
      ability: createTestAbility({
        actions: [
          {
            type: 'placeRemainingLookedCards',
            lookId: 'life-look-1',
            destination: 'life',
            orderMode: 'chooseOrder',
          } as never,
        ],
      }),
      activeDeckWindowId: 'life-look-1',
      deckWindows: {
        'life-look-1': {
          lookId: 'life-look-1',
          deckOwnerId: '0',
          visibility: 'look',
          sourceZone: 'life',
          cards: [first, second],
          exposedCardIds: ['life-a', 'life-b'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['life-a', 'life-b'],
          orderedBucketResults: [],
        },
      },
    };

    const result = placeRemainingLookedCardsStep(
      G,
      '0',
      G.activeResolution,
      G.activeResolution.ability!.actions[0]!,
      ['life-a'],
    );

    expect(result).toBe(INVALID_MOVE);
    expect(G.playerField.life).toEqual([]);
  });

  it('places revealed remaining cards privately under the source card', () => {
    const sourceCard = createTestCard({
      gameCardId: 'source',
      cardsUnder: [],
    });
    const lookedCard = createTestCard({
      gameCardId: 'looked-1',
      visibility: 'private',
    });

    const G = createTestGameState();
    G.playerField.frontLine = [sourceCard];
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source',
      actionIndex: 0,
      ability: createTestAbility({
        actions: [
          {
            type: 'placeRemainingLookedCards',
            lookId: 'look-1',
            destination: 'under',
            orderMode: 'keep',
          } as never,
          {
            type: 'useLookedCardsResult',
            lookId: 'look-1',
            source: 'remainingCards',
          } as never,
        ],
      }),
      activeDeckWindowId: 'look-1',
      deckWindows: {
        'look-1': {
          lookId: 'look-1',
          visibility: 'reveal',
          sourceZone: 'deck',
          cards: [lookedCard],
          exposedCardIds: ['looked-1'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['looked-1'],
          orderedBucketResults: [],
        },
      },
    };

    const result = placeRemainingLookedCardsStep(
      G,
      '0',
      G.activeResolution,
      G.activeResolution.ability!.actions[0]!,
      ['looked-1'],
    );

    expect(result).toEqual({ selectionCount: 0 });
    expect(sourceCard.cardsUnder).toHaveLength(1);
    expect(sourceCard.cardsUnder?.[0]).toMatchObject({
      gameCardId: 'looked-1',
      visibility: 'private',
    });
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'movedToZone',
        cardId: 'looked-1',
        from: 'revealed',
        to: 'under',
      }),
    );
    expect(G.activeResolution?.deckWindows?.['look-1']).toMatchObject({
      cards: [],
      remainingCardIds: [],
      isComplete: true,
    });
    expect(G.activeResolution?.actionIndex).toBe(1);
  });

  it('saves placed remainder cards to savedActionResults when saveResultAs is specified', () => {
    const lookedCard1 = createTestCard({ gameCardId: 'looked-rem-1', visibility: 'private' });
    const lookedCard2 = createTestCard({ gameCardId: 'looked-rem-2', visibility: 'private' });

    const G = createTestGameState();
    const activeResolution: NonNullable<typeof G.activeResolution> = {
      playerId: '0',
      sourceCardId: 'source',
      actionIndex: 0,
      ability: createTestAbility({
        actions: [
          {
            type: 'placeRemainingLookedCards',
            lookId: 'look-rem',
            destination: 'sidelined',
            orderMode: 'keep',
            saveResultAs: 'sidelinedRemainder',
          } as never,
          {
            type: 'draw',
            count: 1,
          } as never,
        ],
      }),
      activeDeckWindowId: 'look-rem',
      deckWindows: {
        'look-rem': {
          lookId: 'look-rem',
          visibility: 'look',
          sourceZone: 'deck',
          cards: [lookedCard1, lookedCard2],
          exposedCardIds: [lookedCard1.gameCardId, lookedCard2.gameCardId],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: [lookedCard1.gameCardId, lookedCard2.gameCardId],
          orderedBucketResults: [],
        },
      },
    };
    G.activeResolution = activeResolution;

    const result = placeRemainingLookedCardsStep(
      G,
      '0',
      activeResolution,
      activeResolution.ability!.actions[0]!,
      [lookedCard1.gameCardId, lookedCard2.gameCardId],
    );

    expect(result).toEqual({ selectionCount: 0 });
    expect(G.activeResolution?.savedActionResults?.sidelinedRemainder).toEqual([
      lookedCard1.gameCardId,
      lookedCard2.gameCardId,
    ]);
    expect(G.playerField.sidelined).toHaveLength(2);
    expect(G.playerField.sidelined.map((c) => c.gameCardId)).toEqual([
      lookedCard1.gameCardId,
      lookedCard2.gameCardId,
    ]);
    expect(G.turnHistory.events.filter((event) => event.type === 'sidelined')).toEqual(
      [lookedCard1, lookedCard2].map((card) =>
        expect.objectContaining({
          cardId: card.gameCardId,
          from: 'deck',
          zoneChangeCause: expect.objectContaining({
            category: 'ability',
            kind: 'directSideline',
            sourceCardId: 'source',
            sourcePlayerId: '0',
            sourceAbilityId: activeResolution.ability?.id,
          }),
        }),
      ),
    );
  });

  it('pushes movedToZone history event for each card restored to life from an open life window', () => {
    const lifeCard1 = createTestCard({ gameCardId: 'life-card-1', visibility: 'private' });
    const lifeCard2 = createTestCard({ gameCardId: 'life-card-2', visibility: 'private' });

    const G = createTestGameState();
    const activeResolution: NonNullable<typeof G.activeResolution> = {
      playerId: '0',
      sourceCardId: 'source',
      actionIndex: 0,
      ability: createTestAbility({
        actions: [
          {
            type: 'placeRemainingLookedCards',
            lookId: 'life-look',
            destination: 'life',
            orderMode: 'keep',
          } as never,
        ],
      }),
      activeDeckWindowId: 'life-look',
      deckWindows: {
        'life-look': {
          lookId: 'life-look',
          deckOwnerId: '0',
          visibility: 'look',
          sourceZone: 'life',
          cards: [lifeCard1, lifeCard2],
          exposedCardIds: [lifeCard1.gameCardId, lifeCard2.gameCardId],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: [lifeCard1.gameCardId, lifeCard2.gameCardId],
          orderedBucketResults: [],
        },
      },
    };
    G.activeResolution = activeResolution;

    placeRemainingLookedCardsStep(
      G,
      '0',
      activeResolution,
      activeResolution.ability!.actions[0]!,
      [],
    );

    const lifeEvents = G.turnHistory.events.filter(
      (e): e is Extract<GameEvent, { type: 'movedToZone' }> =>
        e.type === 'movedToZone' && e.to === 'life',
    );
    expect(lifeEvents).toHaveLength(2);
    expect(lifeEvents.map((e) => e.cardId)).toEqual(['life-card-1', 'life-card-2']);
  });
});

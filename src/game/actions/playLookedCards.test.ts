import { describe, expect, it } from 'vitest';
import { createTestAbility, createTestCard, createTestGameState } from '../test/factories';
import { playLookedCardsHandler } from './playLookedCards';
import { INVALID_MOVE } from '@core-types';
import type { ActiveResolution, PlayLookedCardsAction } from '@core-types';

describe('playLookedCards action', () => {
  it('rejects a card id that is in hand but outside the revealed window', () => {
    const lookedCard = createTestCard({ gameCardId: 'window-card', type: 'character' });
    const forgedCard = createTestCard({ gameCardId: 'forged-hand-card', type: 'character' });
    const action: PlayLookedCardsAction = {
      type: 'playLookedCards',
      lookId: 'revealed-card',
      selectionMin: 0,
      selectionMax: 1,
      restrictions: { type: 'character' },
    };
    const active: ActiveResolution = {
      playerId: '0',
      sourceCardId: 'source-card',
      ability: createTestAbility({ actions: [action] }),
      deckWindows: {
        'revealed-card': {
          lookId: 'revealed-card',
          deckOwnerId: '0',
          visibility: 'reveal',
          sourceZone: 'deck',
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
    const G = createTestGameState({
      activeResolution: active,
      playerField: { ...createTestGameState().playerField, hand: [forgedCard] },
    });

    expect(playLookedCardsHandler(G, '0', active, action, [forgedCard.gameCardId])).toBe(
      INVALID_MOVE,
    );
  });

  it('stages an opponent-owned looked card as a pending play for the deck owner', () => {
    const lookedCard = createTestCard({ gameCardId: 'opponent-looked-card', type: 'character' });
    const action: PlayLookedCardsAction = {
      type: 'playLookedCards',
      lookId: 'opponent-window',
      selectionMin: 1,
      selectionMax: 1,
    };
    const active: ActiveResolution = {
      playerId: '0',
      sourceCardId: 'source-card',
      ability: createTestAbility({ actions: [action] }),
      deckWindows: {
        'opponent-window': {
          lookId: 'opponent-window',
          deckOwnerId: '1',
          visibility: 'reveal',
          sourceZone: 'deck',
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
    const G = createTestGameState({ activeResolution: active });

    expect(playLookedCardsHandler(G, '0', active, action, [lookedCard.gameCardId])).toEqual({
      selectionCount: 1,
    });
    expect(G.playerField.hand.some((card) => card.gameCardId === lookedCard.gameCardId)).toBe(
      false,
    );
    expect(G.playerTwoField.hand.map((card) => card.gameCardId)).toContain(lookedCard.gameCardId);
    expect(G.pendingPlayCard).toMatchObject({
      cardId: lookedCard.gameCardId,
      playerId: '1',
      zoneChangeCause: {
        category: 'ability',
        sourceCardId: 'source-card',
        sourcePlayerId: '0',
        sourceAbilityId: active.ability!.id,
      },
    });
  });

  it('keeps implicit Raid compatibility while allowing an explicit ordinary-play choice', () => {
    const raidCard = createTestCard({
      gameCardId: 'looked-raid-card',
      name: 'SampleEX',
      type: 'character',
      raidTargets: ['SampleEX'],
    });
    const base = createTestCard({ gameCardId: 'raid-base', name: 'SampleEX', type: 'character' });
    const action: PlayLookedCardsAction = {
      type: 'playLookedCards',
      lookId: 'raid-window',
      selectionMin: 0,
      selectionMax: 1,
      raid: true,
    };
    const makeState = () => {
      const active: ActiveResolution = {
        playerId: '0',
        sourceCardId: 'source',
        ability: createTestAbility({ actions: [action] }),
        validTargets: [raidCard.gameCardId],
        deckWindows: {
          'raid-window': {
            lookId: 'raid-window',
            deckOwnerId: '0',
            visibility: 'look',
            sourceZone: 'deck',
            cards: [raidCard],
            exposedCardIds: [raidCard.gameCardId],
            selectedCards: [],
            selectedCardIds: [],
            selectedCount: 0,
            remainingCardIds: [raidCard.gameCardId],
            orderedBucketResults: [],
          },
        },
      };
      return {
        active,
        G: createTestGameState({
          activeResolution: active,
          playerField: { ...createTestGameState().playerField, frontLine: [base] },
        }),
      };
    };

    const ordinary = makeState();
    expect(
      playLookedCardsHandler(
        ordinary.G,
        '0',
        ordinary.active,
        action,
        [raidCard.gameCardId],
        'frontLine',
        'play',
      ),
    ).toEqual({ selectionCount: 1 });
    expect(ordinary.G.pendingPlayCard?.isRaid).toBe(false);

    const implicitRaid = makeState();
    expect(
      playLookedCardsHandler(implicitRaid.G, '0', implicitRaid.active, action, [
        raidCard.gameCardId,
      ]),
    ).toEqual({ selectionCount: 1 });
    expect(implicitRaid.G.pendingPlayCard?.isRaid).toBe(true);

    const raid = makeState();
    expect(
      playLookedCardsHandler(
        raid.G,
        '0',
        raid.active,
        action,
        [raidCard.gameCardId],
        undefined,
        'raid',
      ),
    ).toEqual({ selectionCount: 1 });
    expect(raid.G.pendingPlayCard?.isRaid).toBe(true);
  });

  it('holds a selected card in resolution for a later play-or-hand disposition', () => {
    const lookedCard = createTestCard({
      gameCardId: 'held-looked-card',
      visibility: 'hidden',
      type: 'event',
      requiredEnergy: 2,
    });
    const action: PlayLookedCardsAction = {
      type: 'playLookedCards',
      lookId: 'held-window',
      selectionMin: 0,
      selectionMax: 1,
      holdForDisposition: true,
      restrictions: { energyMax: 2, ignoreAp: true },
    };
    const active: ActiveResolution = {
      playerId: '0',
      turnPlayerId: '0',
      sourceCardId: 'source-card',
      ability: createTestAbility({ actions: [action] }),
      deckWindows: {
        'held-window': {
          lookId: 'held-window',
          deckOwnerId: '0',
          visibility: 'look',
          sourceZone: 'deck',
          cards: [lookedCard],
          exposedCardIds: [],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: [lookedCard.gameCardId],
          orderedBucketResults: [],
        },
      },
    };
    const G = createTestGameState({ activeResolution: active });

    expect(playLookedCardsHandler(G, '0', active, action, [lookedCard.gameCardId])).toEqual({
      selectionCount: 1,
    });
    expect(G.playerField.hand.some((card) => card.gameCardId === lookedCard.gameCardId)).toBe(
      false,
    );
    expect(G.resolution).toContainEqual(
      expect.objectContaining({ gameCardId: lookedCard.gameCardId, visibility: 'public' }),
    );
    expect(active.deckWindows?.['held-window'].heldCardId).toBe(lookedCard.gameCardId);
    expect(
      G.turnHistory.events.some(
        (event) => event.type === 'reveal' && event.cardId === lookedCard.gameCardId,
      ),
    ).toBe(true);
  });
});

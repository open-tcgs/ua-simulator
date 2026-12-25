import { describe, it, expect } from 'vitest';
import { EffectAction, MoveToZoneAction } from '@core-types';
import { createTestCard, createTestGameState } from '../test/factories';
import { sidelineHandler } from './sideline';
import { moveToZoneHandler } from './moveToZone';
import { canConfirmSimultaneousLineMove } from '../movement/lineMovementBatch';
import { getValidTargetsForAction } from '../effectResolver/queries/getValidTargetsForAction';
import { executeActions } from '../effectResolver/execute';
import { drawCard } from '../atoms/drawCard';

describe('moveToZone action', () => {
  it.each([true, false])('moves its source only when a batch includes it (%s)', (includeSource) => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source' });
    const chosen = createTestCard({ gameCardId: 'chosen' });
    G.playerField.frontLine = [];
    G.playerField.energyLine = [source, chosen];

    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'otherLine',
      simultaneous: true,
      ...(includeSource ? { includeSource: true } : {}),
      restrictions: { targetField: 'self', excludeSource: true },
    };

    expect(moveToZoneHandler(G, { ...action, chosenTargets: ['chosen'] }, 'source', '0', 0)).toBe(
      includeSource ? 2 : 1,
    );
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual(
      includeSource ? ['chosen', 'source'] : ['chosen'],
    );
  });

  it.each(['choose', 'moveToZone'] as const)(
    'checks %s protection for the automatically included source',
    (protectedAction) => {
      const G = createTestGameState();
      const source = createTestCard({
        gameCardId: 'source',
        abilities: [
          {
            id: 'source-protection',
            timing: 'continuous',
            passive: true,
            actions: [],
            protection: [
              {
                actions: [protectedAction],
                sourceOwner: 'self',
                enforcement: { mode: 'block' },
              },
            ],
          },
        ],
      });
      const chosen = createTestCard({ gameCardId: 'chosen' });
      G.playerField.frontLine = [];
      G.playerField.energyLine = [source, chosen];

      const action: MoveToZoneAction = {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'otherLine',
        simultaneous: true,
        includeSource: true,
        restrictions: { targetField: 'self', excludeSource: true },
      };
      const canMove = protectedAction === 'choose';
      expect(getValidTargetsForAction(G, action, '0', 'source')).toEqual(canMove ? ['chosen'] : []);
      expect(
        canConfirmSimultaneousLineMove(G, { playerId: '0', sourceCardId: 'source' }, action, [
          'chosen',
        ]),
      ).toBe(canMove);
      expect(
        moveToZoneHandler(G, { ...action, chosenTargets: ['chosen'] }, 'source', '0', 0),
      ).toEqual(canMove ? 2 : { status: 'INVALID', playerId: '0' });
      expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual(
        canMove ? ['chosen', 'source'] : [],
      );
    },
  );

  it('moves all selected attachments to the deck bottom in submitted order', () => {
    const G = createTestGameState();
    const first = createTestCard({ gameCardId: 'first', visibility: 'private' });
    const second = createTestCard({ gameCardId: 'second', visibility: 'private' });
    const unused = createTestCard({ gameCardId: 'unused', visibility: 'private' });
    const host = createTestCard({ gameCardId: 'host', cardsUnder: [first, unused, second] });
    const deckCard = createTestCard({ gameCardId: 'deck-top' });
    G.playerField.frontLine = [host];
    G.playerField.deck = [deckCard];

    const result = moveToZoneHandler(
      G,
      {
        type: 'moveToZone',
        sourceZone: 'under',
        target: 'choice',
        count: 'all',
        chosenTargets: ['second', 'first'],
        destinationZone: 'deck',
        moveLocation: 'bottom',
      },
      host.gameCardId,
      '0',
      0,
    );

    expect(result).toBe(2);
    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual([
      'second',
      'first',
      'deck-top',
    ]);
    expect(host.cardsUnder?.map((card) => card.gameCardId)).toEqual(['unused']);
  });

  it('counts only actual arrivals at the selected destination host', () => {
    const G = createTestGameState();
    const attachment = createTestCard({ gameCardId: 'attachment', visibility: 'private' });
    const alreadyThere = createTestCard({ gameCardId: 'already-there', visibility: 'private' });
    const source = createTestCard({ gameCardId: 'source', cardsUnder: [attachment] });
    const destination = createTestCard({ gameCardId: 'destination', cardsUnder: [alreadyThere] });
    G.playerField.frontLine = [source, destination];
    const result = moveToZoneHandler(
      G,
      {
        type: 'moveToZone',
        sourceZone: 'under',
        target: 'choice',
        count: 'all',
        chosenTargets: ['attachment', 'already-there'],
        parentRestrictions: { zones: ['frontLine'] },
        destinationZone: 'under',
        destinationCardId: destination.gameCardId,
      },
      source.gameCardId,
      '0',
      0,
    );

    expect(result).toBe(1);
    expect(source.cardsUnder).toEqual([]);
    expect(destination.cardsUnder?.map((card) => card.gameCardId)).toEqual([
      'already-there',
      'attachment',
    ]);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'movedToZone',
        cardId: 'attachment',
        zoneChangeCause: expect.objectContaining({ sourceCardId: source.gameCardId }),
      }),
    );
  });

  it('rejects a submitted attachment that fails the effective restriction', () => {
    const G = createTestGameState();
    const matching = createTestCard({ gameCardId: 'matching', visibility: 'private' });
    const other = createTestCard({ gameCardId: 'other', visibility: 'private' });
    const host = createTestCard({ gameCardId: 'host', cardsUnder: [matching, other] });
    G.playerField.frontLine = [host];
    G.playerField.hand = [];
    const action: MoveToZoneAction = {
      type: 'moveToZone',
      sourceZone: 'under',
      target: 'choice',
      destinationZone: 'hand',
      parentRestrictions: { zones: ['frontLine'] },
      conditionalRestrictions: [
        {
          conditions: [{ type: 'triggerReason', value: 'fromHand' }],
          restrictions: { cardId: matching.gameCardId },
        },
      ],
    };
    const ctx = { triggerContext: { playerId: '0', previousZone: 'hand' } };
    expect(moveToZoneHandler(G, { ...action, chosenTargets: ['other'] }, 'host', '0', 0, ctx)).toBe(
      0,
    );
    expect(
      moveToZoneHandler(G, { ...action, chosenTargets: ['matching'] }, 'host', '0', 0, ctx),
    ).toBe(1);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['matching']);
    expect(host.cardsUnder?.map((card) => card.gameCardId)).toEqual(['other']);
  });

  it('should move a card from hand to removal', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'test-card' });
    G.playerField.hand = [card];

    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'choice',
      chosenTargets: ['test-card'],
      destinationZone: 'removal',
    };

    const result = moveToZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.hand).toHaveLength(0);
    expect(G.playerField.removal).toHaveLength(1);
    expect(G.playerField.removal[0].gameCardId).toBe('test-card');
  });

  it('does not count a prohibited Energy Line entry as a successful move', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'no-energy-action-target',
      prohibitedFieldEntryZones: ['energyLine'],
    });
    G.playerField.hand = [card];

    const result = moveToZoneHandler(
      G,
      {
        type: 'moveToZone',
        target: 'choice',
        chosenTargets: [card.gameCardId],
        destinationZone: 'energyLine',
      },
      'source',
      '0',
      0,
    );

    expect(result).toBe(0);
    expect(G.playerField.hand).toEqual([card]);
    expect(G.playerField.energyLine).toEqual([]);
  });

  it('should move a card from sideline to removal', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'test-card' });
    G.playerField.sidelined = [card];

    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'choice',
      chosenTargets: ['test-card'],
      destinationZone: 'removal',
    };

    const result = moveToZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.sidelined).toHaveLength(0);
    expect(G.playerField.removal).toHaveLength(1);
    expect(G.playerField.removal[0].gameCardId).toBe('test-card');
  });

  it('should handle multiple cards', () => {
    const G = createTestGameState();
    const card1 = createTestCard({ gameCardId: '1' });
    const card2 = createTestCard({ gameCardId: '2' });
    G.playerField.hand = [card1, card2];

    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'choice',
      chosenTargets: ['1', '2'],
      destinationZone: 'removal',
    };

    const result = moveToZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(2);
    expect(G.playerField.hand).toHaveLength(0);
    expect(G.playerField.removal).toHaveLength(2);
  });

  it('should move card from frontLine to energyLine when destination is otherLine', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'test-card' });
    G.playerField.frontLine = [card];

    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'choice',
      chosenTargets: ['test-card'],
      destinationZone: 'otherLine',
    };

    moveToZoneHandler(G, action, 'source', '0', 0);

    expect(G.playerField.frontLine).toHaveLength(0);
    expect(G.playerField.energyLine).toHaveLength(1);
    expect(G.playerField.energyLine[0].gameCardId).toBe('test-card');
  });

  it('should move card from energyLine to frontLine when destination is otherLine', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'test-card' });
    G.playerField.energyLine = [card];

    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'choice',
      chosenTargets: ['test-card'],
      destinationZone: 'otherLine',
    };

    moveToZoneHandler(G, action, 'source', '0', 0);

    expect(G.playerField.energyLine).toHaveLength(0);
    expect(G.playerField.frontLine).toHaveLength(1);
    expect(G.playerField.frontLine[0].gameCardId).toBe('test-card');
  });

  it('does not count a prohibited Front Line to otherLine move or satisfy executeIfCount', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'no-energy-other-line-target',
      prohibitedFieldEntryZones: ['energyLine'],
      restForDuration: 0,
    });
    G.playerField.frontLine = [card];
    const actions: EffectAction[] = [
      { type: 'moveToZone', target: 'self', destinationZone: 'otherLine' },
      {
        type: 'switchState',
        target: 'self',
        state: 'resting',
        executeIfCount: { operator: '==', value: 1 },
      },
    ];

    expect(executeActions(G, actions, card.gameCardId, '0')).toBe(0);
    expect(G.playerField.frontLine).toEqual([card]);
    expect(G.playerField.energyLine).toEqual([]);
    expect(card.restForDuration).toBe(0);
  });

  it('counts a legal Energy Line to otherLine move to Front Line', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'energy-other-line-target' });
    G.playerField.energyLine = [card];

    const result = moveToZoneHandler(
      G,
      {
        type: 'moveToZone',
        target: 'choice',
        chosenTargets: [card.gameCardId],
        destinationZone: 'otherLine',
      },
      'source',
      '0',
      0,
    );

    expect(result).toBe(1);
    expect(G.playerField.energyLine).toEqual([]);
    expect(G.playerField.frontLine).toEqual([card]);
  });

  it('should honor moveLocation when moving a card to the bottom of the deck', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'field-card' });
    const deckCard = createTestCard({ gameCardId: 'deck-card' });
    G.playerField.frontLine = [card];
    G.playerField.deck = [deckCard];

    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'choice',
      chosenTargets: ['field-card'],
      destinationZone: 'deck',
      moveLocation: 'bottom',
    };

    const result = moveToZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.frontLine).toHaveLength(0);
    expect(G.playerField.deck.map((entry) => entry.gameCardId)).toEqual([
      'field-card',
      'deck-card',
    ]);
  });

  it('keeps a moved card face up when placing it on top of the deck', () => {
    const G = createTestGameState();
    const opponentHandCard = createTestCard({ gameCardId: 'opp-hand-card', visibility: 'private' });
    const opponentDeckCard = createTestCard({ gameCardId: 'opp-deck-card', visibility: 'public' });
    G.playerTwoField.hand = [opponentHandCard];
    G.playerTwoField.deck = [opponentDeckCard];

    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'choice',
      chosenTargets: ['opp-hand-card'],
      destinationZone: 'deck',
      moveLocation: 'top',
      faceUpOnTop: true,
      restrictions: {
        zones: ['hand'],
        targetField: 'opponent',
      },
    };

    const result = moveToZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(1);
    expect(G.playerTwoField.hand).toHaveLength(0);
    expect(G.playerTwoField.deck.map((entry) => entry.gameCardId)).toEqual([
      'opp-deck-card',
      'opp-hand-card',
    ]);
    expect(G.playerTwoField.deck[0].visibility).toBe('hidden');
    expect(G.playerTwoField.deck[1].visibility).toBe('public');
  });

  it('flips the face-up top card face down when another card covers it', () => {
    const G = createTestGameState();
    const field = G.playerField;
    field.hand = [createTestCard({ gameCardId: 'covering-card', visibility: 'private' })];
    field.deck = [createTestCard({ gameCardId: 'revealed-card', visibility: 'public' })];

    const result = moveToZoneHandler(
      G,
      {
        type: 'moveToZone',
        target: 'choice',
        chosenTargets: ['covering-card'],
        destinationZone: 'deck',
        moveLocation: 'top',
      },
      'source',
      '0',
      0,
    );

    expect(result).toBe(1);
    expect(field.deck).toMatchObject([
      { gameCardId: 'revealed-card', visibility: 'hidden' },
      { gameCardId: 'covering-card', visibility: 'hidden' },
    ]);

    expect(drawCard(field)).toBe(1);
    expect(field.hand).toMatchObject([{ gameCardId: 'covering-card' }]);
    expect(field.deck).toMatchObject([{ gameCardId: 'revealed-card', visibility: 'hidden' }]);
  });

  it('keeps a moved card face up when placing it into life', () => {
    const G = createTestGameState();
    const opponentCharacter = createTestCard({
      gameCardId: 'opp-front-line-card',
      visibility: 'hidden',
    });
    G.playerTwoField.frontLine = [opponentCharacter];

    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'choice',
      chosenTargets: ['opp-front-line-card'],
      destinationZone: 'life',
      faceUpOnTop: true,
      restrictions: {
        zones: ['frontLine'],
        targetField: 'opponent',
      },
    };

    const result = moveToZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(1);
    expect(G.playerTwoField.frontLine).toHaveLength(0);
    expect(G.playerTwoField.life.map((entry) => entry.gameCardId)).toContain('opp-front-line-card');
    expect(
      G.playerTwoField.life.find((entry) => entry.gameCardId === 'opp-front-line-card')?.visibility,
    ).toBe('public');
  });

  it('moves every saved result card under the source face down', () => {
    const source = createTestCard({ gameCardId: 'source' });
    const first = createTestCard({ gameCardId: 'first' });
    const second = createTestCard({ gameCardId: 'second' });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        frontLine: [source, first, second],
      },
      activeResolution: {
        sourceCardId: 'source',
        playerId: '0',
        ability: {
          id: 'test',
          timing: 'onPlayed',
          description: 'test',
          actions: [],
        },
      },
    });

    sidelineHandler(
      G,
      {
        type: 'sideline',
        target: 'choice',
        chosenTargets: ['first', 'second'],
        saveResultAs: 'saved-sideline',
      },
      'source',
      '0',
      0,
    );

    const result = moveToZoneHandler(
      G,
      {
        type: 'moveToZone',
        target: 'savedResult',
        resultKey: 'saved-sideline',
        destinationZone: 'under',
      },
      'source',
      '0',
      0,
    );

    expect(result).toBe(2);
    expect(G.playerField.sidelined).toHaveLength(0);
    expect(G.playerField.frontLine[0].cardsUnder?.map((card) => card.gameCardId)).toEqual([
      'first',
      'second',
    ]);
    expect(G.playerField.frontLine[0].cardsUnder?.map((card) => card.visibility)).toEqual([
      'private',
      'private',
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import { createTestAbility, createTestCard, createTestGameState } from '../../test/factories';
import { placeRemainingLookedCardsStep } from '../../effectResolver/deckWindow/placement';
import { getSelectableTargets } from '../../effectResolver/deckWindow/selectableTargets';
import { handleChooseLookedCardsDestinationStep, handleMoveLookedCardsStep } from './selection';
import type {
  ActiveResolution,
  CardInstance,
  ChooseLookedCardsDestinationAction,
  GameState,
  MoveLookedCardsAction,
} from '@core-types';

function createPrivateWindowState(
  options: {
    visibility?: 'look' | 'reveal';
    selectedVisibility?: 'public' | 'private';
    cards?: CardInstance[];
  } = {},
): { G: GameState; active: ActiveResolution; action: MoveLookedCardsAction } {
  const cards = options.cards ?? [
    createTestCard({ gameCardId: 'looked-one', visibility: 'private' }),
    createTestCard({ gameCardId: 'looked-two', visibility: 'private' }),
  ];
  const action: MoveLookedCardsAction = {
    type: 'moveLookedCards',
    lookId: 'look-1',
    destination: 'hand',
    selectionMin: 0,
    selectionMax: 2,
    selectedVisibility: options.selectedVisibility,
  } as const;
  const active: ActiveResolution = {
    playerId: '0',
    sourceCardId: 'source-card',
    ability: createTestAbility({ actions: [action] }),
    activeDeckWindowId: 'look-1',
    deckWindows: {
      'look-1': {
        lookId: 'look-1',
        visibility: options.visibility ?? 'look',
        sourceZone: 'deck',
        cards,
        exposedCardIds: cards.map((card) => card.gameCardId),
        selectedCards: [],
        selectedCardIds: [],
        selectedCount: 0,
        remainingCardIds: cards.map((card) => card.gameCardId),
        orderedBucketResults: [],
      },
    },
  };
  const G = createTestGameState({ activeResolution: active });

  return { G, active, action };
}

describe('ordered look window placement', () => {
  it.each(['top', 'bottom'] as const)(
    'retains staged cards until the selected %s bucket and remainder are placed',
    (destination) => {
      const cards = ['looked-one', 'looked-two', 'remainder'].map((gameCardId) =>
        createTestCard({ gameCardId, visibility: 'private' }),
      );
      const { G, active, action } = createPrivateWindowState({ cards });
      G.playerField.deck = [createTestCard({ gameCardId: 'existing' })];
      const select = { ...action, destination, orderMode: 'chooseOrder' } as const;
      const remainder = {
        type: 'placeRemainingLookedCards',
        lookId: 'look-1',
        destination: destination === 'top' ? 'bottom' : 'top',
      } as const;
      active.ability = createTestAbility({ actions: [select, remainder] });
      const selectedIds = ['looked-one', 'looked-two'];
      const order = ['looked-two', 'looked-one'];
      const window = active.deckWindows?.['look-1'];
      if (!window) throw new Error('expected test deck window');
      const ids = (entries: CardInstance[]) => entries.map((card) => card.gameCardId);

      expect(handleMoveLookedCardsStep(G, '0', active, select, selectedIds, order)).toEqual({
        selectionCount: 2,
      });
      expect(ids(window.selectedCards)).toEqual(order);
      expect(ids(window.cards)).toEqual(['remainder']);
      expect(ids(G.playerField.deck)).toEqual(['existing']);

      expect(placeRemainingLookedCardsStep(G, '0', active, remainder, [])).toEqual({
        selectionCount: 2,
      });
      expect(ids(G.playerField.deck)).toEqual(
        destination === 'top'
          ? ['remainder', 'existing', 'looked-one', 'looked-two']
          : ['looked-two', 'looked-one', 'existing', 'remainder'],
      );
    },
  );
});

describe('moveLookedCards selected hand reveal', () => {
  it('uses the active controller for owner deck-window restriction matching', () => {
    const controllerFieldCopy = createTestCard({
      gameCardId: 'controller-field-copy',
      name: 'Controller Match',
    });
    const ownerWindowCard = createTestCard({
      gameCardId: 'owner-window-card',
      name: 'Controller Match',
      visibility: 'private',
    });
    const { G, active, action } = createPrivateWindowState({ cards: [ownerWindowCard] });
    G.playerField.frontLine = [controllerFieldCopy];
    active.playerId = '0';
    const ownerAction = {
      ...action,
      restrictions: { notNamedOnField: true },
    } as const;
    active.ability = createTestAbility({ actions: [ownerAction] });
    const window = active.deckWindows?.['look-1'];
    if (!window) throw new Error('expected test deck window');
    window.deckOwnerId = '1';

    expect(getSelectableTargets(G, active, [], '1', ownerAction)).toEqual([]);
    expect(
      handleMoveLookedCardsStep(G, '1', active, ownerAction, [ownerWindowCard.gameCardId], []),
    ).toBe('INVALID_MOVE');
    expect(G.playerField.hand).not.toContainEqual(
      expect.objectContaining({ gameCardId: ownerWindowCard.gameCardId }),
    );
  });

  it('rejects duplicate order IDs without moving any selected card', () => {
    const { G, active, action } = createPrivateWindowState();

    expect(
      handleMoveLookedCardsStep(
        G,
        '0',
        active,
        action,
        ['looked-one', 'looked-two'],
        ['looked-one', 'looked-one'],
      ),
    ).toBe('INVALID_MOVE');
    expect(G.playerField.hand.map((card) => card.gameCardId)).not.toContain('looked-one');
    expect(active.deckWindows?.['look-1']?.selectedCardIds).toEqual([]);
  });

  it('publishes only private-window hand selections in one source-attributed batch', () => {
    const { G, active, action } = createPrivateWindowState();

    expect(
      handleMoveLookedCardsStep(G, '0', active, action, ['looked-one', 'looked-two'], []),
    ).toEqual({ selectionCount: 2 });

    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(
      expect.arrayContaining(['looked-one', 'looked-two']),
    );
    expect(
      G.playerField.hand
        .filter((card) => ['looked-one', 'looked-two'].includes(card.gameCardId))
        .every((card) => card.visibility === 'private'),
    ).toBe(true);
    // Flight-owned presentation: history carries deckWindow, popup list stays empty.
    expect(G.publicReveals ?? []).toEqual([]);
    expect(G.lastPublicReveal?.cardId).toBe('looked-two');
    const revealEvents = G.turnHistory.events.filter((event) => event.type === 'reveal');
    expect(revealEvents).toHaveLength(2);
    expect(revealEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          cardId: 'looked-one',
          sourceCardId: 'source-card',
          deckWindow: expect.objectContaining({ lookId: 'look-1' }),
        }),
        expect.objectContaining({
          cardId: 'looked-two',
          sourceCardId: 'source-card',
          deckWindow: expect.objectContaining({ lookId: 'look-1' }),
        }),
      ]),
    );
    expect(active.deckWindows?.['look-1']?.cards.map((card) => card.gameCardId)).toEqual([]);
  });

  it('does not emit a lifecycle reveal for an explicit private opt-out', () => {
    const { G, active, action } = createPrivateWindowState({ selectedVisibility: 'private' });

    expect(handleMoveLookedCardsStep(G, '0', active, action, ['looked-one'], [])).toEqual({
      selectionCount: 1,
    });

    expect(G.playerField.hand.map((card) => card.gameCardId)).toContain('looked-one');
    expect(G.publicReveals).toEqual([]);
    expect(G.lastPublicReveal).toBeUndefined();
    expect(G.turnHistory.events.filter((event) => event.type === 'reveal')).toEqual([]);
  });

  it('does not create a selected-card lifecycle batch for a whole-window reveal', () => {
    const { G, active, action } = createPrivateWindowState({ visibility: 'reveal' });

    expect(handleMoveLookedCardsStep(G, '0', active, action, ['looked-one'], [])).toEqual({
      selectionCount: 1,
    });

    expect(G.publicReveals).toEqual([]);
    expect(G.lastPublicReveal?.cardId).toBe('looked-one');
    expect(G.turnHistory.events.filter((event) => event.type === 'reveal')).toHaveLength(1);
  });

  it('does not publish a reveal for an empty or invalid selection', () => {
    const empty = createPrivateWindowState();
    expect(handleMoveLookedCardsStep(empty.G, '0', empty.active, empty.action, [], [])).toEqual({
      selectionCount: 0,
    });
    expect(empty.G.publicReveals).toEqual([]);
    expect(empty.G.turnHistory.events.filter((event) => event.type === 'reveal')).toEqual([]);

    const invalid = createPrivateWindowState();
    expect(
      handleMoveLookedCardsStep(invalid.G, '0', invalid.active, invalid.action, ['not-looked'], []),
    ).toEqual('INVALID_MOVE');
    expect(invalid.G.publicReveals).toEqual([]);
    expect(invalid.G.turnHistory.events).toEqual([]);
  });

  it('returns a prohibited Energy Line selection to its deck instead of dropping it', () => {
    const prohibitedCard = createTestCard({
      gameCardId: 'looked-no-energy-entry',
      prohibitedFieldEntryZones: ['energyLine'],
    });
    const { G, active, action } = createPrivateWindowState({ cards: [prohibitedCard] });
    const energyAction = { ...action, destination: 'energyLine' } as const;

    expect(
      handleMoveLookedCardsStep(G, '0', active, energyAction, [prohibitedCard.gameCardId], []),
    ).toEqual({ selectionCount: 0 });

    expect(G.playerField.energyLine).toEqual([]);
    expect(G.playerField.deck).toContainEqual(
      expect.objectContaining({ gameCardId: prohibitedCard.gameCardId }),
    );
    expect(active.deckWindows?.['look-1']?.selectedCards).toEqual([]);
    expect(active.deckWindows?.['look-1']?.cards).toEqual([]);
    expect(G.turnHistory.events).toEqual([]);
  });

  it('recomputes saved-scalar candidates when cached valid targets are absent', () => {
    const matchingCard = createTestCard({ gameCardId: 'scalar-match', requiredEnergy: 0 });
    const mismatchingCard = createTestCard({ gameCardId: 'scalar-mismatch', requiredEnergy: 3 });
    const { G, active, action } = createPrivateWindowState({
      cards: [matchingCard, mismatchingCard],
    });
    active.savedScalarResults = { 'selected-required-energy': 0 };
    active.validTargets = undefined;
    const scalarAction = {
      ...action,
      selectionMax: 1,
      restrictions: {
        matchesSavedScalarRequiredEnergy: { resultKey: 'selected-required-energy' },
      },
    } as const;

    expect(
      handleMoveLookedCardsStep(G, '0', active, scalarAction, [mismatchingCard.gameCardId], []),
    ).toBe('INVALID_MOVE');
    expect(
      handleMoveLookedCardsStep(G, '0', active, scalarAction, [matchingCard.gameCardId], []),
    ).toEqual({ selectionCount: 1 });
  });

  it('places a private looked card under the saved, revalidated destination', () => {
    const looked = createTestCard({ gameCardId: 'looked-under', visibility: 'private' });
    const destination = createTestCard({ gameCardId: 'fixtureDB-destination', name: 'SampleDN' });
    const { G, active, action } = createPrivateWindowState({ cards: [looked] });
    G.playerField.frontLine = [destination];
    active.savedActionResults = { fixtureDBDestination: [destination.gameCardId] };
    active.targets = [looked.gameCardId];
    const underAction: MoveLookedCardsAction = {
      ...action,
      destination: 'under',
      selectionMin: 1,
      selectionMax: 1,
      destinationTarget: { type: 'savedResult' as const, resultKey: 'fixtureDBDestination' },
      destinationRestrictions: {
        name: 'SampleDN',
        zones: ['frontLine', 'energyLine'],
        targetField: 'self' as const,
      },
    };

    expect(handleMoveLookedCardsStep(G, '0', active, underAction, [looked.gameCardId], [])).toEqual(
      {
        selectionCount: 1,
      },
    );
    expect(destination.cardsUnder?.map((card) => card.gameCardId)).toEqual([looked.gameCardId]);
    expect(destination.cardsUnder?.[0]?.visibility).toBe('private');
    expect(active.deckWindows?.['look-1']?.cards).toEqual([]);
    expect(G.turnHistory.events.filter((event) => event.type === 'movedToZone')).toHaveLength(1);
  });

  it('rejects missing, stale, multiple, or consumed saved destinations atomically', () => {
    const cases = [undefined, ['not-on-field'], ['first', 'second'], ['consumed-fixtureDB']] as const;

    for (const savedDestination of cases) {
      const looked = createTestCard({
        gameCardId: `looked-${savedDestination?.join('-') ?? 'missing'}`,
      });
      const { G, active, action } = createPrivateWindowState({ cards: [looked] });
      const nonFixtureDB = createTestCard({ gameCardId: 'not-fixtureDB', name: 'Not SampleDN' });
      const consumedFixtureDB = createTestCard({ gameCardId: 'consumed-fixtureDB', name: 'SampleDN' });
      G.playerField.frontLine = [nonFixtureDB, consumedFixtureDB];
      active.savedActionResults = savedDestination
        ? { fixtureDBDestination: [...savedDestination] }
        : undefined;
      if (savedDestination?.[0] === 'consumed-fixtureDB') {
        active.consumedSavedActionResults = { fixtureDBDestination: ['consumed-fixtureDB'] };
      }
      const underAction: MoveLookedCardsAction = {
        ...action,
        destination: 'under',
        selectionMin: 1,
        selectionMax: 1,
        destinationTarget: { type: 'savedResult' as const, resultKey: 'fixtureDBDestination' },
        destinationRestrictions: {
          name: 'SampleDN',
          zones: ['frontLine', 'energyLine'],
          targetField: 'self' as const,
        },
      };
      const beforeWindow = structuredClone(active.deckWindows?.['look-1']);

      expect(handleMoveLookedCardsStep(G, '0', active, underAction, [looked.gameCardId], [])).toBe(
        'INVALID_MOVE',
      );
      expect(active.deckWindows?.['look-1']).toEqual(beforeWindow);
      expect(G.turnHistory.events.filter((event) => event.type === 'movedToZone')).toEqual([]);
    }
  });

  it('rejects a saved destination that no longer matches the SampleDN restriction atomically', () => {
    const looked = createTestCard({ gameCardId: 'looked-non-fixtureDB' });
    const { G, active, action } = createPrivateWindowState({ cards: [looked] });
    const nonFixtureDB = createTestCard({ gameCardId: 'saved-non-fixtureDB', name: 'Not SampleDN' });
    G.playerField.frontLine = [nonFixtureDB];
    active.savedActionResults = { fixtureDBDestination: [nonFixtureDB.gameCardId] };
    const underAction: MoveLookedCardsAction = {
      ...action,
      destination: 'under',
      selectionMin: 1,
      selectionMax: 1,
      destinationTarget: { type: 'savedResult' as const, resultKey: 'fixtureDBDestination' },
      destinationRestrictions: {
        name: 'SampleDN',
        zones: ['frontLine', 'energyLine'],
        targetField: 'self' as const,
      },
    };
    const beforeWindow = structuredClone(active.deckWindows?.['look-1']);

    expect(handleMoveLookedCardsStep(G, '0', active, underAction, [looked.gameCardId], [])).toBe(
      'INVALID_MOVE',
    );
    expect(active.deckWindows?.['look-1']).toEqual(beforeWindow);
    expect(nonFixtureDB.cardsUnder).toEqual([]);
    expect(G.turnHistory.events.filter((event) => event.type === 'movedToZone')).toEqual([]);
  });
});

describe('opponent-owned deck-window destinations', () => {
  function createOpponentDestinationState() {
    const retainedCard = createTestCard({ gameCardId: 'opponent-top-card' });
    const action: ChooseLookedCardsDestinationAction = {
      type: 'chooseLookedCardsDestination',
      lookId: 'opponent-window',
      choices: ['top', 'sidelined'],
      decisionOwner: 'deckOwner',
    };
    const active: ActiveResolution = {
      playerId: '0',
      sourceCardId: 'source-card',
      actionIndex: 0,
      ability: createTestAbility({ actions: [action] }),
      activeDeckWindowId: 'opponent-window',
      deckWindows: {
        'opponent-window': {
          lookId: 'opponent-window',
          deckOwnerId: '1',
          visibility: 'reveal',
          sourceZone: 'deck',
          cards: [retainedCard],
          exposedCardIds: [retainedCard.gameCardId],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: [retainedCard.gameCardId],
          orderedBucketResults: [],
        },
      },
    };
    const G = createTestGameState({ activeResolution: active });
    G.playerField.deck = [createTestCard({ gameCardId: 'controller-top-card' })];
    G.playerTwoField.deck = [createTestCard({ gameCardId: 'opponent-bottom-card' })];
    return { G, active, action, retainedCard };
  }

  it('places an opponent-owned revealed card into that opponent sideline', () => {
    const { G, active, action, retainedCard } = createOpponentDestinationState();

    expect(
      handleChooseLookedCardsDestinationStep(
        G,
        '0',
        active,
        action,
        [retainedCard.gameCardId],
        'top',
        'sidelined',
      ),
    ).toEqual({ selectionCount: 0 });

    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual(['controller-top-card']);
    expect(G.playerField.sidelined).toEqual([]);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual([
      'opponent-top-card',
    ]);
  });

  it('returns an opponent-owned revealed card to the top of that opponent deck', () => {
    const { G, active, action, retainedCard } = createOpponentDestinationState();

    expect(
      handleChooseLookedCardsDestinationStep(
        G,
        '0',
        active,
        action,
        [retainedCard.gameCardId],
        'top',
        'top',
      ),
    ).toEqual({ selectionCount: 0 });

    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual(['controller-top-card']);
    expect(G.playerTwoField.deck.map((card) => card.gameCardId)).toEqual([
      'opponent-bottom-card',
      'opponent-top-card',
    ]);
  });
});

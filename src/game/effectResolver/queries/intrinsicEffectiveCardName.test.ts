import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { getEffectiveCardName } from './getEffectiveCardName';
import { moveCard } from '../mutators/moveCard';

const REPLACED = 'Talulah, the Undying Black Snake';
const PRINTED = 'Fighter Talulah';

function intrinsicCard(id = 'talulah') {
  return createTestCard({
    gameCardId: id,
    name: PRINTED,
    abilities: [
      {
        id: 'talulah-intrinsic-name',
        timing: 'continuous',
        conditions: [{ type: 'sidelineCount', operator: '>=', value: 15 }],
        nameReplacement: { name: REPLACED, intrinsic: true },
        actions: [],
      },
    ],
  });
}

function addSidelineCount(
  G: ReturnType<typeof createTestGameState>,
  player: '0' | '1',
  count: number,
) {
  const field = player === '0' ? G.playerField : G.playerTwoField;
  field.sidelined = Array.from({ length: count }, (_, index) =>
    createTestCard({ gameCardId: `${player}-sideline-${index}`, name: `Sideline ${index}` }),
  );
}

const persistentZones = [
  'frontLine',
  'energyLine',
  'hand',
  'deck',
  'sidelined',
  'life',
  'removal',
] as const;
const thresholdCases = persistentZones.flatMap((zone) =>
  (['0', '1'] as const).flatMap((owner) => [14, 15, 16].map((count) => ({ zone, owner, count }))),
);

function placeInPersistentZone(
  G: ReturnType<typeof createTestGameState>,
  card: ReturnType<typeof intrinsicCard>,
  owner: '0' | '1',
  zone: (typeof persistentZones)[number],
  count: number,
) {
  const field = owner === '0' ? G.playerField : G.playerTwoField;
  addSidelineCount(G, owner, count - (zone === 'sidelined' ? 1 : 0));
  field[zone].push(card);
}

describe('intrinsic effective card names', () => {
  it.each(thresholdCases)(
    'uses exact $count sideline cards for $owner $zone',
    ({ zone, owner, count }) => {
      const G = createTestGameState();
      const card = intrinsicCard(`${owner}-${zone}-${count}`);
      placeInPersistentZone(G, card, owner, zone, count);
      expect(getEffectiveCardName(G, card, owner === '0' ? '1' : '0')).toBe(
        count >= 15 ? REPLACED : PRINTED,
      );
    },
  );

  it.each([14, 15, 16])('uses the threshold count in persistent zones (%i)', (count) => {
    const G = createTestGameState();
    const card = intrinsicCard();
    addSidelineCount(G, '0', count);
    G.playerField.hand.push(card);
    expect(getEffectiveCardName(G, card, '0')).toBe(count >= 15 ? REPLACED : PRINTED);
  });

  it('captures replacement identity before recovery lowers the live sideline count', () => {
    const G = createTestGameState();
    const card = intrinsicCard('recovering-talulah');
    addSidelineCount(G, '0', 14);
    G.playerField.sidelined.push(card);

    expect(getEffectiveCardName(G, card, '1')).toBe(REPLACED);
    moveCard(G, card.gameCardId, 'hand');
    expect(getEffectiveCardName(G, card, '1')).toBe(PRINTED);
    expect(G.playerField.hand).toContain(card);
  });

  it('keeps a sideline event snapshot at the identity captured before the move', () => {
    const G = createTestGameState();
    const card = intrinsicCard('sidelined-talulah');
    addSidelineCount(G, '0', 14);
    G.playerField.hand.push(card);

    expect(getEffectiveCardName(G, card, '0')).toBe(PRINTED);
    moveCard(G, card.gameCardId, 'sidelined');
    expect(getEffectiveCardName(G, card, '0')).toBe(REPLACED);
    const event = G.turnHistory.events.find(
      (candidate) => candidate.type === 'sidelined' && candidate.cardId === card.gameCardId,
    );
    expect(
      event && event.type === 'sidelined' ? event.cardSnapshot?.effectiveName : undefined,
    ).toBe(PRINTED);
  });

  it('resolves the intrinsic name in front, energy, sideline, life, removal, deck, and under', () => {
    const zones = ['frontLine', 'energyLine', 'sidelined', 'life', 'removal', 'deck'] as const;
    for (const zone of zones) {
      const G = createTestGameState();
      const card = intrinsicCard(zone);
      addSidelineCount(G, '0', 15);
      const field = G.playerField;
      field[zone].push(card);
      expect(getEffectiveCardName(G, card, '0')).toBe(REPLACED);
    }

    const G = createTestGameState();
    const nested = intrinsicCard('under-deep');
    const parent = createTestCard({
      gameCardId: 'parent',
      cardsUnder: [createTestCard({ gameCardId: 'under-middle', cardsUnder: [nested] })],
    });
    addSidelineCount(G, '0', 15);
    G.playerField.frontLine.push(parent);
    expect(getEffectiveCardName(G, nested, '0')).toBe(REPLACED);
  });

  it('uses the owning player for hidden identity, not the querying player', () => {
    const G = createTestGameState();
    const card = intrinsicCard('player-one-card');
    addSidelineCount(G, '1', 15);
    G.playerTwoField.hand.push(card);
    expect(getEffectiveCardName(G, card, '0')).toBe(REPLACED);

    G.playerTwoField.sidelined = G.playerTwoField.sidelined.slice(0, 14);
    expect(getEffectiveCardName(G, card, '0')).toBe(PRINTED);
  });

  it('uses persisted deck-window ownership even when the active resolver is another player', () => {
    const G = createTestGameState({
      activeResolution: {
        playerId: '0',
        deckWindows: {
          look: {
            lookId: 'look',
            deckOwnerId: '1',
            visibility: 'look',
            sourceZone: 'deck',
            cards: [intrinsicCard('window-card')],
            exposedCardIds: ['window-card'],
            selectedCards: [],
            selectedCardIds: [],
            selectedCount: 0,
            remainingCardIds: [],
            orderedBucketResults: [],
          },
        },
      },
    });
    addSidelineCount(G, '1', 15);
    const card = G.activeResolution!.deckWindows!.look.cards[0]!;
    expect(getEffectiveCardName(G, card, '0')).toBe(REPLACED);
  });

  it('uses the real field placement when a stale deck-window snapshot also contains the card', () => {
    const card = intrinsicCard('field-window-duplicate');
    const G = createTestGameState({
      activeResolution: {
        playerId: '0',
        deckWindows: {
          stale: {
            lookId: 'stale',
            deckOwnerId: '1',
            visibility: 'look',
            sourceZone: 'deck',
            cards: [card],
            exposedCardIds: [card.gameCardId],
            selectedCards: [],
            selectedCardIds: [],
            selectedCount: 0,
            remainingCardIds: [],
            orderedBucketResults: [],
          },
        },
      },
    });
    addSidelineCount(G, '0', 15);
    G.playerField.frontLine.push(card);
    card.suppressedTimings = ['continuous'];
    expect(getEffectiveCardName(G, card, '0')).toBe(PRINTED);
  });

  it('prefers an actual deep-under card over a stale opponent-owned window snapshot', () => {
    const nested = intrinsicCard('deep-window-duplicate');
    const parent = createTestCard({
      gameCardId: 'deep-parent',
      cardsUnder: [
        createTestCard({
          gameCardId: 'deep-middle',
          cardsUnder: [nested],
        }),
      ],
    });
    const G = createTestGameState({
      activeResolution: {
        playerId: '0',
        deckWindows: {
          stale: {
            lookId: 'stale',
            deckOwnerId: '1',
            visibility: 'look',
            sourceZone: 'deck',
            cards: [nested],
            exposedCardIds: [nested.gameCardId],
            selectedCards: [],
            selectedCardIds: [],
            selectedCount: 0,
            remainingCardIds: [],
            orderedBucketResults: [],
          },
        },
      },
    });
    addSidelineCount(G, '0', 15);
    addSidelineCount(G, '1', 14);
    G.playerField.frontLine.push(parent);
    expect(getEffectiveCardName(G, nested, '1')).toBe(REPLACED);
  });

  it('uses the explicit transient owner only when a resolution owner is supplied', () => {
    const G = createTestGameState({ activeResolution: { playerId: '0' } });
    const card = intrinsicCard('transient-card');
    G.resolution.push(card);
    addSidelineCount(G, '1', 15);
    expect(getEffectiveCardName(G, card)).toBe(PRINTED);
    expect(getEffectiveCardName(G, card, '1')).toBe(REPLACED);
  });

  it('accepts only a validated explicit owner for an unbound transient card', () => {
    const G = createTestGameState();
    const card = intrinsicCard('unbound-transient');
    addSidelineCount(G, '1', 15);
    expect(getEffectiveCardName(G, card)).toBe(PRINTED);
    expect(getEffectiveCardName(G, card, '1')).toBe(REPLACED);
    expect(getEffectiveCardName(G, card, 'invalid-owner')).toBe(PRINTED);
  });

  it('fails closed for an unknown resolution owner instead of guessing the active seat', () => {
    const G = createTestGameState({ activeResolution: { playerId: '0' } });
    const card = intrinsicCard('unknown-owner');
    G.resolution.push(card);
    addSidelineCount(G, '0', 15);
    expect(getEffectiveCardName(G, card)).toBe(PRINTED);
  });

  it('does not infer revealed ownership from the active seat', () => {
    const G = createTestGameState({
      activeResolution: { playerId: '0', revealedCards: [intrinsicCard('revealed-unknown')] },
    });
    const card = G.activeResolution!.revealedCards![0]!;
    addSidelineCount(G, '0', 15);
    expect(getEffectiveCardName(G, card)).toBe(PRINTED);
    addSidelineCount(G, '1', 15);
    expect(getEffectiveCardName(G, card, '1')).toBe(REPLACED);
  });

  it('does not mutate state or activate unrelated abilities while resolving identity', () => {
    const G = createTestGameState();
    addSidelineCount(G, '0', 15);
    const card = intrinsicCard('no-side-effects');
    card.abilities.push({
      id: 'unrelated-on-play',
      timing: 'onPlayed',
      actions: [{ type: 'draw', count: 1 }],
    });
    G.playerField.hand.push(card);
    const before = structuredClone(G);
    expect(getEffectiveCardName(G, card, '0')).toBe(REPLACED);
    expect(G).toEqual(before);
  });

  it('ignores field-only and temporary intrinsic declarations off-field', () => {
    const G = createTestGameState();
    addSidelineCount(G, '0', 15);
    const fieldOnly = createTestCard({
      gameCardId: 'field-only',
      name: PRINTED,
      abilities: [
        {
          id: 'field-only-name',
          timing: 'continuous',
          nameReplacement: { name: REPLACED },
          actions: [],
        },
      ],
    });
    const tempIntrinsic = intrinsicCard('temporary-intrinsic');
    tempIntrinsic.abilities = [];
    tempIntrinsic.tempAbilities = [intrinsicCard('temp-definition').abilities[0]!];
    G.playerField.hand.push(fieldOnly, tempIntrinsic);
    expect(getEffectiveCardName(G, fieldOnly, '0')).toBe(PRINTED);
    expect(getEffectiveCardName(G, tempIntrinsic, '0')).toBe(PRINTED);
  });

  it('ignores stale field suppression off-field but preserves field suppression', () => {
    const G = createTestGameState();
    addSidelineCount(G, '0', 15);
    const card = intrinsicCard();
    card.suppressedTimings = ['continuous'];
    G.playerField.hand.push(card);
    expect(getEffectiveCardName(G, card, '0')).toBe(REPLACED);
    G.playerField.hand = [];
    G.playerField.frontLine.push(card);
    expect(getEffectiveCardName(G, card, '0')).toBe(PRINTED);
  });
});

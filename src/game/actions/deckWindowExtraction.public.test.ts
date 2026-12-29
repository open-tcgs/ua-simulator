import { describe, expect, it } from 'vitest';
import type { CardAbility } from '../../types/actions/publicTypes';
import { CardAbilitySchema } from '../../types/actions/schemas';
import { createTestCard, GameTestDriver } from '../test';

const lookId = 'extraction';
const lookedIds = ['selected', 'next', 'last'];

function setUpWindow(
  driver: GameTestDriver,
  {
    type,
    owner,
    withoutPlay,
    blocked,
    full,
  }: {
    type: 'character' | 'event';
    owner: '0' | '1';
    withoutPlay: boolean;
    blocked: boolean;
    full: boolean;
  },
) {
  driver.setLife('0', 5).setLife('1', 5).setTurn(owner);
  const actions: CardAbility['actions'] = [
    { type: 'lookAtTopDeck', lookId, count: 3, visibility: 'reveal' },
    { type: 'useLookedCardsResult', lookId, source: 'topRevealedCard' },
    withoutPlay
      ? {
          type: 'moveToZone',
          target: 'lastMovedCard',
          destinationZone: 'hand',
          saveResultAs: 'extracted',
        }
      : {
          type: 'playCard',
          target: 'lastMovedCard',
          isInteractive: false,
          destinationZone: 'energyLine',
          saveResultAs: 'extracted',
        },
    { type: 'useLookedCardsResult', lookId, source: 'remainingCards' },
    {
      type: 'chooseTarget',
      target: 'choice',
      count: 1,
      restrictions: { cardId: 'source', targetField: 'self', zones: ['frontLine'] },
    },
    { type: 'placeRemainingLookedCards', lookId, destination: 'top', orderMode: 'keep' },
  ];
  const ability = CardAbilitySchema.parse({
    id: 'window-extraction',
    timing: 'activateMain',
    actions,
  });
  driver.addCard(createTestCard({ abilities: [ability] }), {
    id: 'source',
    zone: 'frontLine',
    player: owner,
  });
  for (const id of ['below-window', 'last', 'next']) {
    driver.addCard(createTestCard({ visibility: 'private' }), {
      id,
      zone: 'deck',
      player: owner,
    });
  }
  driver.addCard(
    createTestCard({
      type,
      visibility: 'private',
      prohibitedFieldEntryZones: blocked ? ['energyLine'] : undefined,
      abilities: [{ id: 'played-draw', timing: 'onPlayed', actions: [{ type: 'draw', count: 1 }] }],
    }),
    { id: 'selected', zone: 'deck', player: owner },
  );
  if (owner === '1') {
    driver.addCard(createTestCard(), { id: 'turn-draw', zone: 'deck', player: owner });
  }
  if (full) {
    for (let i = 0; i < 4; i++) {
      driver.addCard(createTestCard(), {
        id: `occupied-${i}`,
        zone: 'energyLine',
        player: owner,
      });
    }
  }
  return ability;
}

function expectCardConservation(
  driver: GameTestDriver,
  {
    type,
    owner,
    withoutPlay,
    extracted,
    remaining,
  }: {
    type: 'character' | 'event';
    owner: '0' | '1';
    withoutPlay: boolean;
    extracted: boolean;
    remaining: readonly string[];
  },
) {
  const field = driver.field(owner);
  const destination = withoutPlay ? 'hand' : type === 'event' ? 'sidelined' : 'energyLine';
  if (extracted)
    expect(field[destination]).toContainEqual(
      expect.objectContaining({
        gameCardId: 'selected',
        visibility: withoutPlay ? 'private' : 'public',
      }),
    );
  const containers = [
    field.deck,
    field.hand,
    field.frontLine,
    field.energyLine,
    field.sidelined,
    driver.G.resolution,
  ];
  for (const id of lookedIds) {
    expect(containers.flat().filter((card) => card.gameCardId === id)).toHaveLength(1);
  }
  // The on-play draw takes the first card after the window returns to the deck.
  const drawn = extracted && !withoutPlay ? 1 : 0;
  expect(
    field.hand.filter((card) => remaining.includes(card.gameCardId)).map((card) => card.gameCardId),
  ).toEqual(remaining.slice(0, drawn));
  expect(
    field.deck.filter((card) => remaining.includes(card.gameCardId)).map((card) => card.gameCardId),
  ).toEqual(remaining.slice(drawn).reverse());
}

describe('deck-window extraction through public moves', () => {
  it.each([
    { type: 'character', flow: 'immediate', owner: '0' },
    { type: 'character', flow: 'accept replacement', owner: '1' },
    { type: 'character', flow: 'cancel replacement', owner: '0' },
    { type: 'character', flow: 'blocked', owner: '1' },
    { type: 'event', flow: 'immediate', owner: '1' },
    { type: 'event', flow: 'full field', owner: '0' },
    { type: 'event', flow: 'blocked', owner: '0' },
    { type: 'character', flow: 'move without playing', owner: '1' },
  ] as const)('$type, $flow, player $owner', async ({ type, flow, owner }) => {
    const driver = new GameTestDriver();
    const withoutPlay = flow === 'move without playing';
    const blocked = flow === 'blocked';
    const full = flow === 'full field' || flow.endsWith('replacement');
    const cancelled = flow === 'cancel replacement';
    const extracted = !blocked && !cancelled;
    const played = extracted && !withoutPlay;
    const ability = setUpWindow(driver, { type, owner, withoutPlay, blocked, full });
    const window = () => driver.resolution?.deckWindows?.[lookId];
    const expectMembership = (ids: string[]) => {
      expect(window()).toMatchObject({
        deckOwnerId: owner,
        remainingCardIds: ids,
        visibility: 'reveal',
        cards: ids.map((gameCardId) => ({
          gameCardId,
          visibility: owner === '0' ? 'private' : 'hidden',
        })),
        exposedCardIds: lookedIds,
        revealResult: { topCardId: 'selected', cardIds: lookedIds },
      });
    };
    const playReceipts = () =>
      driver.G.turnHistory.events.filter(
        (event) => event.type === 'playedCard' && event.cardId === 'selected',
      );

    await driver.activateMainAbility('source', ability.id, owner);
    if (full && type === 'character') {
      expect(driver.stage).toBe('pickFieldReplacement');
      expectMembership(lookedIds);
      expect(playReceipts()).toHaveLength(0);
      if (cancelled) await driver.cancelFieldReplacement();
      else await driver.pickFieldReplacement('occupied-0', owner);
    }

    const remaining = extracted ? lookedIds.slice(1) : lookedIds;
    expectMembership(remaining);
    expect(driver.stage).toBe('pickAbilityTarget');
    expect(driver.resolution).toMatchObject({
      actionIndex: 4,
      lastActionResultCount: remaining.length,
      lastMovedCardId: remaining[0],
      savedActionResults: { extracted: extracted ? ['selected'] : [] },
    });
    expect(playReceipts()).toHaveLength(Number(played));
    if (played) {
      expect(playReceipts()[0]).toMatchObject({
        originalSourceZone: 'deck',
        playerId: owner,
        provenance: { category: 'ability', sourceCardId: 'source', sourceAbilityId: ability.id },
      });
    }
    expect(
      driver.G.turnHistory.events.filter(
        (event) =>
          event.type === 'movedToZone' &&
          event.from === 'deckWindow' &&
          event.cardId === 'selected',
      ),
    ).toHaveLength(Number(extracted));
    await driver.pickTargets(['source']);
    expect(playReceipts()).toHaveLength(Number(played));
    expect(
      driver.G.turnHistory.events.filter(
        (event) =>
          event.type === 'cardsDrawn' && event.reason === 'ability' && event.playerId === owner,
      ),
    ).toHaveLength(Number(played));
    expectCardConservation(driver, { type, owner, withoutPlay, extracted, remaining });
  });
});

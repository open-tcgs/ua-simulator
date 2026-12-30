import { embeddedTestCard } from '../test/builders';
import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../test/factories';
import { GameTestDriver } from '../test/gameTestDriver';
import {
  findCardContainer,
  getValidTargetsForAction,
  resolveTargetIds,
} from '../effectResolver/queries';
import { revealHandler } from './reveal';
import { moveToZoneHandler } from './moveToZone';
import { savedResultCardMatchHandler } from '../effectResolver/conditions/savedResultCardMatch';
import { RevealActionSchema, type RevealAction } from '../../types/actions/reveal';

const privateUnder = (gameCardId: string, overrides = {}) =>
  createTestCard({ gameCardId, visibility: 'private', ...overrides });

function setupState() {
  const source = createTestCard({
    gameCardId: 'kyora',
    name: 'Kyora Sazanami',
    cardsUnder: [privateUnder('under-source')],
  });
  const rakuzaichi = createTestCard({
    gameCardId: 'rakuzaichi',
    name: 'Rakuzaichi',
    cardsUnder: [privateUnder('under-rakuzaichi', { affinities: 'Tou' })],
  });
  const unrelated = createTestCard({
    gameCardId: 'unrelated',
    name: 'Other Site',
    cardsUnder: [privateUnder('under-unrelated')],
  });
  const publicUnder = createTestCard({
    gameCardId: 'public-under-parent',
    name: 'Rakuzaichi',
    cardsUnder: [createTestCard({ gameCardId: 'under-public', visibility: 'public' })],
  });

  const G = createTestGameState({
    playerField: createTestField({
      frontLine: [source, rakuzaichi, unrelated, publicUnder],
    }),
    activeResolution: {
      sourceCardId: 'kyora',
    },
  });

  return G;
}

const action: RevealAction = {
  type: 'reveal',
  sourceZone: 'under',
  target: 'choice',
  count: 1,
  destinationZone: 'none',
  saveResultAs: 'revealed-under-card',
  restrictions: { visibility: 'hidden', minSelection: 0, maxSelection: 1 },
  parentRestrictions: {
    targetField: 'self',
    zones: ['frontLine'],
    anyOf: [{ cardId: 'source' }, { name: 'Rakuzaichi' }],
  },
};

const departureReveal = {
  type: 'reveal',
  sourceZone: 'under',
  source: 'triggeringDeparture',
  saveResultAs: 'departed',
} as const;
const departureMove = {
  type: 'moveToZone',
  target: 'savedResult',
  resultKey: 'departed',
  destinationZone: 'hand',
} as const;

describe('reveal', () => {
  it('reveals only the exact private departure attachments and moves them to hand', () => {
    const privateCard = privateUnder('departed-private');
    const publicCard = createTestCard({ gameCardId: 'departed-public', visibility: 'public' });
    const G = createTestGameState({
      playerField: createTestField({ sidelined: [privateCard, publicCard] }),
      activeResolution: {},
    });
    expect(findCardContainer(G, 'departed-private')).toMatchObject({
      zone: 'sidelined',
      playerId: '0',
    });
    const action = departureReveal;

    expect(
      revealHandler(G, action, 'departed-source', '0', 0, {
        triggerContext: {
          playerId: '0',
          triggeringCardId: 'departed-source',
          previousZone: 'frontLine',
          destinationZone: 'sidelined',
          triggeringCardPreviousState: {
            privateUnderCardIds: ['departed-private'],
          },
        },
      }),
    ).toBe(1);
    expect(G.activeResolution?.savedActionResults?.departed).toEqual(['departed-private']);
    expect(moveToZoneHandler(G, departureMove, 'departed-source', '0', 0)).toBe(1);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['departed-private']);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['departed-public']);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({ cardId: 'departed-private', from: 'sidelined' }),
    );
  });

  it('does not resurrect stale departure ids or reveal the same attachment twice', () => {
    const G = createTestGameState({
      playerField: createTestField({ sidelined: [privateUnder('still-sidelined')] }),
      activeResolution: {},
    });
    const action = departureReveal;
    const context = {
      triggerContext: {
        playerId: '0',
        triggeringCardId: 'source',
        previousZone: 'energyLine',
        destinationZone: 'sidelined',
        triggeringCardPreviousState: {
          privateUnderCardIds: ['still-sidelined', 'already-gone'],
        },
      },
    };
    expect(revealHandler(G, action, 'source', '0', 0, context)).toBe(1);
    expect(moveToZoneHandler(G, departureMove, 'source', '0', 0)).toBe(1);
    expect(revealHandler(G, action, 'source', '0', 0, context)).toBe(0);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['still-sidelined']);
  });

  it('plays the exact revealed event from under its host and cleans it up after When Played', async () => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 5).setLife('1', 5);
    const heldEvent = privateUnder('exact-held-event', {
      type: 'event',
      abilities: [
        {
          id: 'under-event-draw',
          timing: 'onPlayed',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const other = { ...heldEvent, gameCardId: 'other-held-event' };
    const source = driver.addCard(
      createTestCard({
        cardsUnder: [other, heldEvent],
        abilities: [
          {
            id: 'use-held-event',
            timing: 'activateMain',
            actions: [
              { ...action, parentRestrictions: { cardId: 'source' } },
              {
                type: 'playCard',
                target: 'savedResult',
                resultKey: action.saveResultAs,
                zones: ['under'],
                destinationZoneAfterPlay: 'removal',
              },
            ],
          },
        ],
      }),
      { zone: 'frontLine' },
    );
    driver.addCard(createTestCard(), { id: 'second-draw', zone: 'deck' });
    driver.addCard(createTestCard(), { id: 'event-draw', zone: 'deck' });
    await driver.activateMainAbility(source);
    await driver.pickTargets([heldEvent.gameCardId]);

    expect(driver.isInZone('event-draw', 'hand', '0')).toBe(true);
    expect(driver.isInZone('second-draw', 'deck', '0')).toBe(true);
    expect(driver.isInZone(heldEvent.gameCardId, 'removal', '0')).toBe(true);
    expect(driver.G.resolution.map((card) => card.gameCardId)).not.toContain(heldEvent.gameCardId);
    expect(driver.findCard(source)?.cardsUnder).toMatchObject([
      { gameCardId: other.gameCardId, visibility: 'private' },
    ]);
    expect(driver.G.turnHistory.events.filter((event) => event.type === 'playedCard')).toEqual([
      expect.objectContaining({
        cardId: heldEvent.gameCardId,
        originalSourceZone: 'under',
        provenance: expect.objectContaining({ sourceCardId: source }),
      }),
    ]);
    expect(driver.G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'movedToZone',
        cardId: heldEvent.gameCardId,
        from: 'under',
        to: 'resolution',
        zoneChangeCause: expect.objectContaining({ sourceCardId: source }),
      }),
    );
  });

  it.each([
    ['wrong triggering host', { triggeringCardId: 'other-source' }],
    ['missing departure snapshot', { triggeringCardPreviousState: undefined }],
    ['not a field departure', { previousZone: 'hand' }],
  ])('%s does not reveal captured ids', (_label, overrides) => {
    const G = createTestGameState({
      playerField: createTestField({ sidelined: [privateUnder('guarded-card')] }),
      activeResolution: {},
    });
    const action = departureReveal;
    const context = {
      triggerContext: {
        playerId: '0',
        triggeringCardId: 'source',
        previousZone: 'frontLine',
        destinationZone: 'sidelined',
        triggeringCardPreviousState: { privateUnderCardIds: ['guarded-card'] },
        ...overrides,
      },
    };
    expect(revealHandler(G, action, 'source', '0', 0, context)).toBe(0);
    expect(G.publicReveals).toEqual([]);
    expect(G.activeResolution?.savedActionResults?.departed).toEqual([]);
    expect(G.playerField.sidelined[0]).toMatchObject({
      gameCardId: 'guarded-card',
      visibility: 'private',
    });
  });

  it('rejects a host filter for reveals outside an under-card selection', () => {
    expect(RevealActionSchema.safeParse({ ...action, sourceZone: 'hand' }).success).toBe(false);
    expect(RevealActionSchema.safeParse({ ...action, destinationZone: 'hand' }).success).toBe(
      false,
    );
    expect(
      RevealActionSchema.safeParse({
        ...departureReveal,
        destinationZone: 'sidelined',
      }).success,
    ).toBe(false);
  });

  it.each(['0', '1'] as const)('snapshots opponent-owned BP for controller %s', (controller) => {
    const owner = controller === '0' ? '1' : '0';
    const under = createTestCard({
      gameCardId: 'opponent-under',
      visibility: 'private',
      power: 4000,
      abilities: [
        {
          id: 'own-turn-bp',
          timing: 'duringYourTurn',
          actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
        },
      ],
    });
    const G = createTestGameState({
      activeResolution: { sourceCardId: 'revealer', playerId: controller, turnPlayerId: owner },
    });
    const field = owner === '0' ? G.playerField : G.playerTwoField;
    field.frontLine = [createTestCard({ gameCardId: 'parent', cardsUnder: [under] })];
    const revealAction: RevealAction = {
      ...action,
      parentRestrictions: { targetField: 'opponent', zones: ['frontLine'] },
      chosenTargets: [under.gameCardId],
    };
    expect(getValidTargetsForAction(G, revealAction, controller, 'revealer')).toContain(
      under.gameCardId,
    );
    revealHandler(G, revealAction, 'revealer', controller, 0);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'reveal',
        cardId: under.gameCardId,
        cardSnapshot: expect.objectContaining({ baseBp: 4000, effectiveBp: 5000 }),
      }),
    );
  });

  it('offers hidden under-cards only from source or matching parent cards', () => {
    const G = setupState();

    expect(getValidTargetsForAction(G, action, '0', 'kyora')).toEqual([
      'under-source',
      'under-rakuzaichi',
    ]);
  });

  it('does not reveal a confirmed card after its host stops matching', () => {
    const G = setupState();
    const host = G.playerField.frontLine[1]!;
    embeddedTestCard(host).name = 'Unrelated Site';

    expect(
      revealHandler(G, { ...action, chosenTargets: ['under-rakuzaichi'] }, 'kyora', '0', 0),
    ).toBe(0);
    expect(G.publicReveals).toHaveLength(0);
    expect(host.cardsUnder?.[0]?.visibility).toBe('private');
  });

  it('can Raid the exact revealed card from under its host onto an eligible base', async () => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
    const top = privateUnder('revealed-raid', {
      raidTargets: ['Raid Base'],
      keywords: { raid: { name: 'raid', value: 1 } },
    });
    const base = driver.addCard(createTestCard({ name: 'Raid Base' }), { zone: 'frontLine' });
    const source = driver.addCard(
      createTestCard({
        cardsUnder: [top],
        abilities: [
          {
            id: 'reveal-and-raid',
            timing: 'activateMain',
            actions: [
              {
                ...action,
                parentRestrictions: { cardId: 'source' },
              },
              {
                type: 'playCard',
                target: 'savedResult',
                resultKey: action.saveResultAs,
                zones: ['under'],
                raid: true,
                raidOptions: { baseTarget: 'choice' },
              },
            ],
          },
        ],
      }),
      { zone: 'frontLine' },
    );

    await driver.activateMainAbility(source);
    await driver.pickTargets([top.gameCardId]);
    await driver.raidTarget(base);

    expect(driver.G.publicReveals.map(({ cardId }) => cardId)).toEqual([top.gameCardId]);
    expect(driver.isInZone(top.gameCardId, 'frontLine', '0')).toBe(true);
    expect(driver.findCard(top.gameCardId)?.raidedCard).toBe(base);
    expect(driver.findCard(source)?.cardsUnder).toHaveLength(0);
  });

  it.each([
    {
      followUp: { type: 'moveToZone', destinationZone: 'hand' },
      expectedZone: 'hand',
    },
    {
      followUp: { type: 'playCard', destinationZone: 'energyLine', playState: 'active' },
      expectedZone: 'energyLine',
    },
  ] as const)(
    '$followUp.type acts only on matching cards from a multi-card reveal',
    async ({ followUp, expectedZone }) => {
      const driver = new GameTestDriver();
      driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
      const nonmatching = privateUnder('revealed-nonmatch');
      const matching = privateUnder('revealed-tou', { affinities: 'Tou' });
      const unrevealed = privateUnder('unrevealed-tou', { affinities: 'Tou' });
      const source = driver.addCard(
        createTestCard({
          cardsUnder: [nonmatching, matching, unrevealed],
          abilities: [
            {
              id: 'reveal-and-filter',
              timing: 'activateMain',
              actions: [
                {
                  ...action,
                  count: 2,
                  restrictions: { visibility: 'hidden', minSelection: 2, maxSelection: 2 },
                  parentRestrictions: { cardId: 'source' },
                },
                {
                  ...followUp,
                  target: 'savedResult',
                  resultKey: action.saveResultAs,
                  restrictions: { affinity: 'Tou', zones: ['under'] },
                },
              ],
            },
          ],
        }),
        { zone: 'frontLine' },
      );

      await driver.activateMainAbility(source);
      await driver.pickTargets([nonmatching.gameCardId, matching.gameCardId]);

      expect(driver.G.publicReveals.map(({ cardId }) => cardId)).toEqual([
        nonmatching.gameCardId,
        matching.gameCardId,
      ]);
      expect(driver.isInZone(matching.gameCardId, expectedZone, '0')).toBe(true);
      expect(driver.findCard(source)?.cardsUnder?.map(({ gameCardId }) => gameCardId)).toEqual([
        nonmatching.gameCardId,
        unrevealed.gameCardId,
      ]);
    },
  );

  it('reveals a chosen under-card, returns it under its parent, and saves the exact id', () => {
    const G = setupState();

    const revealed = revealHandler(
      G,
      { ...action, chosenTargets: ['under-rakuzaichi'] },
      'kyora',
      '0',
      0,
    );

    expect(revealed).toBe(1);
    expect(G.publicReveals.map(({ cardId }) => cardId)).toEqual(['under-rakuzaichi']);
    expect(G.playerField.frontLine[1]?.cardsUnder?.map((card) => card.gameCardId)).toContain(
      'under-rakuzaichi',
    );
    expect(G.activeResolution?.savedActionResults?.['revealed-under-card']).toEqual([
      'under-rakuzaichi',
    ]);
    expect(
      resolveTargetIds(
        G,
        {
          type: 'moveToZone',
          target: 'savedResult',
          resultKey: 'revealed-under-card',
          destinationZone: 'none',
        },
        'kyora',
        '0',
      ),
    ).toEqual(['under-rakuzaichi']);
  });

  it('does not create activeResolution just to save reveal results', () => {
    const G = setupState();
    G.activeResolution = undefined;

    const revealed = revealHandler(
      G,
      { ...action, chosenTargets: ['under-rakuzaichi'] },
      'kyora',
      '0',
      0,
    );

    expect(revealed).toBe(1);
    expect(G.activeResolution).toBeUndefined();
  });

  it('savedResultCardMatch checks the saved card identity and does not fall back when missing', () => {
    const G = setupState();
    G.activeResolution = {
      sourceCardId: 'kyora',
      savedActionResults: {
        'revealed-under-card': ['under-rakuzaichi'],
      },
    };

    expect(
      savedResultCardMatchHandler(
        G,
        {
          type: 'savedResultCardMatch',
          resultKey: 'revealed-under-card',
          restrictions: { affinity: 'Tou' },
        },
        'kyora',
        '0',
      ),
    ).toBe(true);
    expect(
      savedResultCardMatchHandler(
        G,
        { type: 'savedResultCardMatch', resultKey: 'missing', restrictions: { affinity: 'Tou' } },
        'kyora',
        '0',
      ),
    ).toBe(false);
  });
});

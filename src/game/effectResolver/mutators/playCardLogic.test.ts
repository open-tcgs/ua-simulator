import { embeddedTestCard } from '../../test/factories';
import { getPrintedAbilities } from '../../selectors/cardDefinitionResolver';
import { optionalCardDefinition } from '../../selectors/cardDefinitionResolver';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestAbility, createTestCard, createTestGameState } from '../../test/factories';
import { playCardLogic } from './playCardLogic';
import { playCardHandler } from '../../actions/playCard';
import type { CardInstance, GameState, PlayCardAction, ZoneChangeCause } from '@core-types';

vi.mock('../logic', async () => {
  const actual = await vi.importActual<typeof import('../logic')>('../logic');
  return {
    ...actual,
    triggerAbilities: vi.fn(),
  };
});

import { triggerAbilities } from '../logic';
import { historyCheckHandler } from '../conditions/historyCheck';
import {
  cancelFieldReplacement,
  replaceFieldCard,
} from '../logic/abilityMoves/placementOrchestration';

function expectRevealedPlayOutcome(
  G: GameState,
  card: CardInstance,
  other: CardInstance,
  cause: ZoneChangeCause,
  success: boolean,
) {
  const revealed = G.activeResolution?.revealedCards ?? [];
  const owners = [
    ...G.playerField.frontLine,
    ...G.playerField.sidelined,
    ...G.playerTwoField.frontLine,
    ...G.playerTwoField.sidelined,
    ...G.resolution,
    ...revealed,
  ].filter((entry) => entry.gameCardId === card.gameCardId);
  expect(owners).toHaveLength(1);
  expect(owners[0].visibility).toBe(success ? 'public' : 'private');
  expect(revealed).toEqual(success ? [other] : [card, other]);
  const plays = G.turnHistory.events.filter((event) => event.type === 'playedCard');
  expect(plays).toHaveLength(Number(success));
  expect(
    vi.mocked(triggerAbilities).mock.calls.filter(([, timing]) => timing === 'onPlayed'),
  ).toHaveLength(Number(success));
  if (success) {
    const destination = embeddedTestCard(card).type === 'event' ? G.playerField.sidelined : G.playerField.frontLine;
    expect(destination).toContainEqual(owners[0]);
    expect(plays[0]).toMatchObject({
      cardId: card.gameCardId,
      originalSourceZone: 'revealed',
      provenance: cause,
    });
  }
}

describe('playCardLogic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([false, true])(
    'saves one exact revealed play receipt with a physical source alias (full = %s)',
    (full) => {
      const card = createTestCard({ gameCardId: 'selected', visibility: 'private' });
      const other = createTestCard({ gameCardId: 'unrelated', visibility: 'private' });
      const G = createTestGameState();
      const action: PlayCardAction = {
        type: 'playCard',
        target: 'savedResult',
        resultKey: 'revealed-choice',
        saveResultAs: 'played',
        destinationZone: 'frontLine',
      };
      const ability = createTestAbility({ actions: [action] });
      const pending = { ability, sourceCardId: 'source', playerId: '0' };
      G.pendingAbilities = [pending];
      G.activeResolution = {
        ...pending,
        phase: 'ITERATING_ACTIONS',
        actionIndex: 0,
        correlationId: 'record-revealed-play',
        revealedCards: [{ ...card }, other],
        savedActionResults: { 'revealed-choice': [card.gameCardId] },
      };
      G.playerField.hand = [card];
      if (full)
        G.playerField.frontLine = Array.from({ length: 4 }, (_, i) =>
          createTestCard({ gameCardId: `occupant-${i}` }),
        );
      vi.mocked(triggerAbilities).mockReturnValue(false);
      playCardHandler(G, action, 'source', '0', 0);
      if (full) {
        expect(G.playerField.hand).toEqual([card]);
        expect(G.activeResolution.revealedCards).toHaveLength(2);
        replaceFieldCard(G, 'occupant-0', G.pendingPlayCard?.resolutionDecision);
      }
      expect(G.playerField.hand).toEqual([]);
      expect(G.activeResolution.revealedCards).toEqual([other]);
      expect(G.activeResolution.savedActionResults?.played).toEqual([card.gameCardId]);
      expect(G.activeResolution.completedActionResults?.played).toEqual({
        kind: 'play',
        entries: [{ cardId: card.gameCardId, fromZone: 'hand', raid: false }],
      });
      expect(
        G.playerField.frontLine.filter((entry) => entry.gameCardId === card.gameCardId),
      ).toHaveLength(1);
    },
  );

  it.each([
    { type: 'character', outcome: 'immediate', success: true },
    { type: 'character', outcome: 'accept', success: true, full: true },
    { type: 'character', outcome: 'cancel', success: false, full: true },
    { type: 'character', outcome: 'prohibited', success: false, prohibited: true },
    { type: 'character', outcome: 'wrong owner', success: false, player: '1' },
    { type: 'event', outcome: 'immediate', success: true },
    { type: 'event', outcome: 'full field', success: true, full: true },
    { type: 'event', outcome: 'prohibited', success: false, prohibited: true },
    { type: 'event', outcome: 'wrong owner', success: false, player: '1' },
  ] as const)('conserves the exact revealed $type during $outcome', (scenario) => {
    const { type, outcome, success } = scenario;
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'selected',
      type,
      visibility: 'private',
      prohibitedFieldEntryZones: 'prohibited' in scenario ? ['frontLine'] : undefined,
    });
    const other = createTestCard({ gameCardId: 'unrelated', visibility: 'private' });
    const ability = createTestAbility({ id: 'revealed-play', actions: [] });
    const context = { playerId: '0', ability, sourceCardId: 'source' };
    G.pendingAbilities = [context];
    G.activeResolution = {
      ...context,
      actionIndex: 0,
      phase: 'ITERATING_ACTIONS',
      revealedCards: [card, other],
    };
    if ('full' in scenario) {
      G.playerField.frontLine = Array.from({ length: 4 }, (_, i) =>
        createTestCard({ gameCardId: `occupant-${i}` }),
      );
    }
    const cause = { category: 'ability' as const, sourceCardId: 'source', sourcePlayerId: '0' };
    vi.mocked(triggerAbilities).mockReturnValue(false);
    playCardLogic(G, scenario.player ?? '0', card.gameCardId, 'frontLine', 'revealed', {
      playMode: 'effect',
      zoneChangeCause: cause,
    });
    expect(Boolean(G.pendingPlayCard)).toBe(type === 'character' && 'full' in scenario);
    if (G.pendingPlayCard) {
      expect(G.pendingPlayCard.cardId).toBe(card.gameCardId);
      expect(G.activeResolution.revealedCards).toEqual([card, other]);
      expect(triggerAbilities).not.toHaveBeenCalled();
      const decision = G.pendingPlayCard.resolutionDecision;
      if (outcome === 'accept') replaceFieldCard(G, 'occupant-0', decision);
      else cancelFieldReplacement(G, decision);
    }
    expectRevealedPlayOutcome(G, card, other, cause, success);
  });

  it.each(['revealed', 'deckWindow'] as const)(
    'stages an event by exact instance from %s',
    (zone) => {
      const G = createTestGameState();
      const event = createTestCard({
        gameCardId: 'selected-event',
        type: 'event',
        visibility: 'private',
      });
      const other = createTestCard({ ...event, gameCardId: 'other-event' });
      const cards = [event, other];
      const window = {
        lookId: 'looked',
        deckOwnerId: '1',
        visibility: 'look' as const,
        sourceZone: 'deck' as const,
        cards,
        exposedCardIds: [],
        selectedCards: [],
        selectedCardIds: [],
        selectedCount: 0,
        remainingCardIds: cards.map((card) => card.gameCardId),
        orderedBucketResults: [],
      };
      G.activeResolution = {
        playerId: '1',
        ...(zone === 'revealed' ? { revealedCards: cards } : { deckWindows: { looked: window } }),
      };
      // An incorrect owner cannot consume the source card.
      expect(playCardLogic(G, '0', event.gameCardId, undefined, zone)).toBe(false);
      expect(cards.map((card) => card.gameCardId)).toEqual(['selected-event', 'other-event']);
      playCardLogic(G, '1', event.gameCardId, undefined, zone, { triggerOnPlayed: false });
      expect(cards.map((card) => card.gameCardId)).toEqual(['other-event']);
      expect(G.playerTwoField.sidelined).toMatchObject([
        { gameCardId: 'selected-event', visibility: 'public' },
      ]);
      expect(G.resolution).toEqual([]);
      if (zone === 'deckWindow') expect(window.remainingCardIds).toEqual(['other-event']);
    },
  );

  it.each([true, false])(
    'preserves event ability-play provenance with triggers enabled=%s',
    (triggerOnPlayed) => {
      const G = createTestGameState();
      const event = createTestCard({
        gameCardId: 'ability-event',
        type: 'event',
        affinities: 'Team Hilltop Lodge',
      });
      G.playerField.hand = [event];
      const zoneChangeCause = {
        category: 'ability' as const,
        sourceCardId: 'ability-source',
        sourcePlayerId: '0',
        sourceAbilityId: 'ability-source-play',
      };
      vi.mocked(triggerAbilities).mockReturnValue(false);
      playCardLogic(G, '0', event.gameCardId, 'frontLine', 'hand', {
        playMode: 'effect',
        triggerOnPlayed,
        zoneChangeCause,
      });
      expect(G.turnHistory.events.find((entry) => entry.type === 'playedCard')).toMatchObject({
        cardId: event.gameCardId,
        cardType: 'event',
        isRaid: false,
        provenance: zoneChangeCause,
        cardSnapshot: { affinities: 'Team Hilltop Lodge' },
      });
      expect(G.playerField.sidelined.some((card) => card.gameCardId === event.gameCardId)).toBe(
        true,
      );
    },
  );

  it('records normal event plays with rule provenance', () => {
    const G = createTestGameState();
    const event = createTestCard({
      gameCardId: 'normal-event',
      type: 'event',
      affinities: 'Team Hilltop Lodge',
    });
    G.playerField.hand = [event];
    playCardLogic(G, '0', event.gameCardId, 'frontLine', 'hand', { playMode: 'normal' });
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'movedToZone',
        cardId: event.gameCardId,
        to: 'sidelined',
        zoneChangeCause: expect.objectContaining({
          category: 'rule',
          kind: 'normalPlayCleanup',
        }),
      }),
    );
    expect(G.turnHistory.events.find((entry) => entry.type === 'playedCard')).toMatchObject({
      cardId: event.gameCardId,
      isRaid: false,
      provenance: { category: 'rule', sourcePlayerId: '0', sourceCardId: event.gameCardId },
      cardSnapshot: { affinities: 'Team Hilltop Lodge' },
    });
  });

  it('records a normally played character returning itself as an ability move', async () => {
    const actual = await vi.importActual<typeof import('../logic')>('../logic');
    vi.mocked(triggerAbilities).mockImplementationOnce(actual.triggerAbilities);
    const G = createTestGameState();
    const character = createTestCard({
      gameCardId: 'normal-character',
      abilities: [
        createTestAbility({
          id: 'normal-character-on-play',
          timing: 'onPlayed',
          actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'hand' }],
        }),
      ],
    });
    G.playerField.hand = [character];

    playCardLogic(G, '0', character.gameCardId, 'frontLine', 'hand', { playMode: 'normal' });

    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'movedToZone',
        cardId: character.gameCardId,
        from: 'frontLine',
        to: 'hand',
        zoneChangeCause: expect.objectContaining({
          category: 'ability',
          sourceCardId: character.gameCardId,
        }),
      }),
    );
  });

  it('records one ability-caused sideline-to-field movement before on-play triggers', () => {
    const source = createTestCard({ gameCardId: 'effect-source' });
    const played = createTestCard({ gameCardId: 'effect-played' });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        frontLine: [source],
        sidelined: [played],
      },
      activeResolution: {
        ability: createTestAbility({ id: 'effect-source-ability', actions: [] }),
        playerId: '0',
        sourceCardId: source.gameCardId,
      },
    });
    const zoneChangeCause = {
      category: 'ability' as const,
      sourceCardId: source.gameCardId,
      sourcePlayerId: '0',
      sourceAbilityId: 'effect-source-ability',
    };

    vi.mocked(triggerAbilities).mockReturnValue(false);

    expect(
      playCardLogic(G, '0', played.gameCardId, 'frontLine', 'sidelined', {
        zoneChangeCause,
      }),
    ).toBe(false);

    expect(G.turnHistory.events.filter((event) => event.type === 'movedToZone')).toEqual([
      expect.objectContaining({
        cardId: played.gameCardId,
        from: 'sidelined',
        to: 'frontLine',
        zoneChangeCause,
      }),
    ]);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'playedCard',
        cardId: played.gameCardId,
        originalSourceZone: 'sidelined',
      }),
    );
  });

  it('records replacement removal provenance alongside the persisted play movement', () => {
    const source = createTestCard({ gameCardId: 'overflow-source' });
    const played = createTestCard({ gameCardId: 'overflow-played' });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        frontLine: [
          createTestCard({ gameCardId: 'front-0' }),
          createTestCard({ gameCardId: 'front-1' }),
          createTestCard({ gameCardId: 'front-2' }),
          source,
        ],
        sidelined: [played],
      },
      activeResolution: {
        ability: createTestAbility({ id: 'overflow-source-ability', actions: [] }),
        playerId: '0',
        sourceCardId: source.gameCardId,
      },
    });
    const zoneChangeCause = {
      category: 'ability' as const,
      sourceCardId: source.gameCardId,
      sourcePlayerId: '0',
      sourceAbilityId: 'overflow-source-ability',
    };

    vi.mocked(triggerAbilities).mockReturnValue(false);

    expect(
      playCardLogic(G, '0', played.gameCardId, 'frontLine', 'sidelined', {
        zoneChangeCause,
      }),
    ).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement' });
    expect(G.pendingPlayCard?.zoneChangeCause).toEqual(zoneChangeCause);
    expect(G.pendingPlayCard?.originalPlayMode).toBe('effect');
    expect(G.turnHistory.events.filter((event) => event.type === 'movedToZone')).toHaveLength(0);

    replaceFieldCard(G, 'front-0', G.pendingPlayCard?.resolutionDecision);

    expect(G.turnHistory.events.filter((event) => event.type === 'movedToZone')).toEqual([
      expect.objectContaining({
        cardId: 'front-0',
        from: 'frontLine',
        to: 'removal',
        zoneChangeCause,
      }),
      expect.objectContaining({
        cardId: played.gameCardId,
        from: 'sidelined',
        to: 'frontLine',
        zoneChangeCause,
      }),
    ]);
  });

  it('preserves normal-play provenance through delayed full-line replacement', () => {
    const played = createTestCard({ gameCardId: 'normal-overflow-played' });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        sidelined: [played],
        frontLine: [
          createTestCard({ gameCardId: 'normal-front-0' }),
          createTestCard({ gameCardId: 'normal-front-1' }),
          createTestCard({ gameCardId: 'normal-front-2' }),
          createTestCard({ gameCardId: 'normal-front-3' }),
        ],
      },
      activeResolution: {
        ability: createTestAbility({ id: 'normal-play-resolution', actions: [] }),
        playerId: '0',
        sourceCardId: played.gameCardId,
      },
    });

    vi.mocked(triggerAbilities).mockReturnValue(false);

    expect(
      playCardLogic(G, '0', played.gameCardId, 'frontLine', 'sidelined', {
        playMode: 'normal',
      }),
    ).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement' });
    expect(G.pendingPlayCard).toMatchObject({
      cardId: played.gameCardId,
      playMode: 'effect',
      originalPlayMode: 'normal',
    });

    replaceFieldCard(G, 'normal-front-0', G.pendingPlayCard?.resolutionDecision);

    expect(G.turnHistory.events.filter((event) => event.type === 'movedToZone')).toEqual([
      expect.objectContaining({
        cardId: 'normal-front-0',
        from: 'frontLine',
        to: 'removal',
        zoneChangeCause: expect.objectContaining({ category: 'rule', kind: 'normalPlayCleanup' }),
      }),
      expect.objectContaining({ cardId: played.gameCardId, from: 'sidelined', to: 'frontLine' }),
    ]);
  });

  it('keeps normal hand-play movement free of ability provenance', () => {
    const played = createTestCard({ gameCardId: 'normal-hand-play' });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, hand: [played] },
    });

    vi.mocked(triggerAbilities).mockReturnValue(false);

    expect(playCardLogic(G, '0', played.gameCardId, 'frontLine')).toBe(false);

    expect(G.turnHistory.events.filter((event) => event.type === 'movedToZone')).toEqual([]);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'playedCard',
        cardId: played.gameCardId,
        originalSourceZone: 'hand',
      }),
    );
  });

  it('registers future event abilities as turn-scoped delayed field effects', () => {
    const delayedAbility = createTestAbility({
      id: 'event-on-combat-end',
      timing: 'onCombatPhaseEnd',
      actions: [{ type: 'draw', count: 1 }],
    });
    const eventCard = createTestCard({
      gameCardId: 'delayed-event',
      name: 'Delayed Event',
      type: 'event',
      abilities: [
        createTestAbility({
          id: 'event-on-played',
          timing: 'onPlayed',
          actions: [{ type: 'draw', count: 1 }],
        }),
        delayedAbility,
      ],
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [eventCard],
      },
    });

    vi.mocked(triggerAbilities).mockReturnValue(false);

    expect(playCardLogic(G, '0', 'delayed-event', 'frontLine')).toBe(false);

    expect(G.fieldEffects).toContainEqual(
      expect.objectContaining({
        type: 'delayedAbility',
        timing: 'onCombatPhaseEnd',
        abilityId: 'event-on-combat-end',
        sourceCardId: 'delayed-event',
        playerId: '0',
        duration: 'turn',
      }),
    );
    const delayedEffect = G.fieldEffects.find((effect) => effect.type === 'delayedAbility');
    expect(getPrintedAbilities(delayedEffect?.sourceCard).map((ability) => ability.id)).toEqual([
      delayedAbility.id,
    ]);
  });

  it('moves an effect-played event to its destination when unrelated pending abilities remain', () => {
    const eventCard = createTestCard({
      gameCardId: 'elixir',
      name: 'Elixir of Life',
      type: 'event',
      abilities: [],
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        sidelined: [eventCard],
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            id: 'parent-ability',
            actions: [{ type: 'playCard', target: 'choice', zones: ['sidelined'] }],
          }),
          sourceCardId: 'parent-source',
          playerId: '0',
        },
      ],
      activeResolution: {
        ability: createTestAbility({ id: 'parent-ability', actions: [] }),
        playerId: '0',
        sourceCardId: 'parent-source',
        actionIndex: 0,
        context: { playerId: '0', sourceCardId: 'parent-source' },
      },
    });

    vi.mocked(triggerAbilities).mockReturnValue(true);

    const result = playCardLogic(G, '0', 'elixir', 'frontLine', 'sidelined', {
      triggerOnPlayed: true,
      destinationZone: 'removal',
    });

    expect(result).toBe(true);
    expect(G.resolution.some((card) => card.gameCardId === 'elixir')).toBe(false);
    expect(G.playerField.removal.some((card) => card.gameCardId === 'elixir')).toBe(true);
  });

  it('prompts for replacement when an incoming unit reduces the front-line limit', () => {
    const reducer = createTestCard({
      gameCardId: 'colossal',
      abilities: [
        createTestAbility({
          id: 'front-line-limit',
          timing: 'continuous',
          actions: [
            {
              type: 'modifyFrontLineLimit',
              amount: -1,
              conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
            },
          ],
        }),
      ],
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [reducer],
        frontLine: [
          createTestCard({ gameCardId: 'front-1' }),
          createTestCard({ gameCardId: 'front-2' }),
          createTestCard({ gameCardId: 'front-3' }),
        ],
      },
    });

    const result = playCardLogic(G, '0', 'colossal', 'frontLine');

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
      playerId: '0',
    });
    expect(G.pendingPlayCard).toMatchObject({
      cardId: 'colossal',
      playerId: '0',
      targetZone: 'frontLine',
      fromZone: 'hand',
    });
    expect(G.playerField.frontLine).toHaveLength(3);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['colossal']);
  });

  it('preserves normal resting play after cancelling an overflow replacement and choosing another line', () => {
    const played = createTestCard({ gameCardId: 'cancelled-overflow-play' });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [played],
        energyLine: Array.from({ length: 4 }, (_, index) =>
          createTestCard({ gameCardId: `full-energy-${index}` }),
        ),
      },
    });

    vi.mocked(triggerAbilities).mockReturnValue(false);

    expect(playCardLogic(G, '0', played.gameCardId, 'energyLine')).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
    });
    expect(G.pendingPlayCard?.resting).toBe(true);
    const replacementDecision = G.pendingPlayCard?.resolutionDecision;
    expect(replacementDecision).toBeDefined();

    expect(cancelFieldReplacement(G, replacementDecision)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
      playerId: '0',
    });
    expect(G.pendingPlayCard?.targetZone).toBeUndefined();
    expect(playCardLogic(G, '0', played.gameCardId, 'frontLine')).toBe(false);

    expect(G.playerField.frontLine).toContainEqual(
      expect.objectContaining({
        gameCardId: played.gameCardId,
        restForDuration: 1,
      }),
    );
  });

  it('lets a card-level active play-state override an effect that plays the card resting', () => {
    const activeSite = createTestCard({
      gameCardId: 'active-site',
      name: 'Active Site',
      type: 'site',
      playRestrictions: [
        {
          zone: 'any',
          playState: 'active',
          conditions: [{ type: 'always' }],
        },
      ],
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [activeSite],
      },
    });

    vi.mocked(triggerAbilities).mockReturnValue(false);

    expect(
      playCardLogic(G, '0', 'active-site', 'energyLine', 'hand', {
        restForDuration: 1,
      }),
    ).toBe(false);

    expect(G.playerField.energyLine).toContainEqual(
      expect.objectContaining({ gameCardId: 'active-site', restForDuration: 0 }),
    );
  });
  it('snapshots a raided Commander effective event type for played-this-turn history', () => {
    const commander = createTestCard({
      gameCardId: 'raided-commander',
      name: 'Commander',
      isRaided: true,
      abilities: [
        createTestAbility({
          id: 'effective-event-type',
          timing: 'continuous',
          conditions: [{ type: 'isRaided' }],
          actions: [
            {
              type: 'addEffectiveType',
              effectiveType: 'event',
              restrictions: { color: ['purple'], type: 'character', excludeName: 'Commander' },
              targetZones: ['hand'],
            },
          ],
        }),
      ],
    });
    const target = createTestCard({
      gameCardId: 'purple-character',
      name: 'Power',
      color: 'purple',
      type: 'character',
    });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, frontLine: [commander], hand: [target] },
    });
    vi.mocked(triggerAbilities).mockReturnValue(false);

    expect(playCardLogic(G, '0', target.gameCardId, 'frontLine')).toBe(false);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'playedCard',
        cardId: target.gameCardId,
        cardType: 'character',
        playedAsTypes: ['event'],
      }),
    );
    expect(
      optionalCardDefinition(G.playerField.frontLine.find((card) => card.gameCardId === target.gameCardId))?.type,
    ).toBe('character');

    G.playerField.frontLine = G.playerField.frontLine.filter(
      (card) => card.gameCardId !== commander.gameCardId,
    );
    expect(
      historyCheckHandler(
        G,
        { type: 'historyCheck', value: 'playedThisTurn', restrictions: { type: 'event' } },
        target.gameCardId,
        '0',
      ),
    ).toBe(true);
  });

  it.each(['normal', 'effect'] as const)(
    'snapshots a self-matching intrinsic type for a %s play',
    (playMode) => {
      const sprite = createTestCard({
        gameCardId: 'sprite',
        cardNumber: 'test-sprite',
        type: 'character',
        abilities: [
          createTestAbility({
            timing: 'continuous',
            actions: [
              {
                type: 'addEffectiveType',
                effectiveType: 'event',
                intrinsic: true,
                restrictions: { matchesSourceCardProperties: ['cardNumber'] },
                targetZones: ['hand'],
              },
            ],
          }),
        ],
      });
      const G = createTestGameState({
        playerField: { ...createTestGameState().playerField, hand: [sprite] },
      });
      playCardLogic(G, '0', sprite.gameCardId, 'frontLine', 'hand', { playMode });
      expect(G.turnHistory.events.find((event) => event.type === 'playedCard')).toMatchObject({
        cardId: 'sprite',
        playedAsTypes: ['event'],
      });
    },
  );

  it('does not snapshot an event type before Commander is raided', () => {
    const commander = createTestCard({
      gameCardId: 'inactive-commander',
      name: 'Commander',
      isRaided: false,
      abilities: [
        createTestAbility({
          id: 'effective-event-type',
          timing: 'continuous',
          conditions: [{ type: 'isRaided' }],
          actions: [
            {
              type: 'addEffectiveType',
              effectiveType: 'event',
              restrictions: { color: ['purple'], type: 'character', excludeName: 'Commander' },
              targetZones: ['hand'],
            },
          ],
        }),
      ],
    });
    const target = createTestCard({
      gameCardId: 'purple-character',
      color: 'purple',
      type: 'character',
    });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, frontLine: [commander], hand: [target] },
    });
    vi.mocked(triggerAbilities).mockReturnValue(false);

    expect(playCardLogic(G, '0', target.gameCardId, 'frontLine')).toBe(false);
    expect(
      G.turnHistory.events.find((event) => event.type === 'playedCard')?.playedAsTypes,
    ).toBeUndefined();
    expect(
      historyCheckHandler(
        G,
        { type: 'historyCheck', value: 'playedThisTurn', restrictions: { type: 'event' } },
        target.gameCardId,
        '0',
      ),
    ).toBe(false);
  });

  describe('apCostPaid tracking', () => {
    it('records explicit apCostPaid for normal character play', () => {
      const card = createTestCard({ gameCardId: 'fixtureDJ-0', name: 'SampleDW SampleDX' });
      const G = createTestGameState({
        playerField: { ...createTestGameState().playerField, hand: [card] },
      });
      vi.mocked(triggerAbilities).mockReturnValue(false);

      playCardLogic(G, '0', card.gameCardId, 'frontLine', 'hand', {
        playMode: 'normal',
        apCostPaid: 0,
      });

      const event = G.turnHistory.events.find((e) => e.type === 'playedCard');
      expect(event).toMatchObject({
        cardId: card.gameCardId,
        apCostPaid: 0,
      });
    });

    it('records explicit apCostPaid for normal event play', () => {
      const eventCard = createTestCard({ gameCardId: 'custom-event', type: 'event' });
      const G = createTestGameState({
        playerField: { ...createTestGameState().playerField, hand: [eventCard] },
      });
      vi.mocked(triggerAbilities).mockReturnValue(false);

      playCardLogic(G, '0', eventCard.gameCardId, 'frontLine', 'hand', {
        playMode: 'normal',
        apCostPaid: 2,
      });

      const event = G.turnHistory.events.find((e) => e.type === 'playedCard');
      expect(event).toMatchObject({
        cardId: eventCard.gameCardId,
        apCostPaid: 2,
      });
    });

    it('falls back to card.apCost for normal play when options.apCostPaid is omitted', () => {
      const cardWithCost2 = createTestCard({ gameCardId: 'expensive-unit', apCost: 2 });
      const G = createTestGameState({
        playerField: { ...createTestGameState().playerField, hand: [cardWithCost2] },
      });
      vi.mocked(triggerAbilities).mockReturnValue(false);

      playCardLogic(G, '0', cardWithCost2.gameCardId, 'frontLine', 'hand', {
        playMode: 'normal',
      });

      const event = G.turnHistory.events.find((e) => e.type === 'playedCard');
      expect(event).toMatchObject({
        cardId: cardWithCost2.gameCardId,
        apCostPaid: 2,
      });
    });

    it('falls back to 1 for normal play when card.apCost is undefined and options.apCostPaid is omitted', () => {
      const defaultCard = createTestCard({ gameCardId: 'std-unit' });
      const G = createTestGameState({
        playerField: { ...createTestGameState().playerField, hand: [defaultCard] },
      });
      vi.mocked(triggerAbilities).mockReturnValue(false);

      playCardLogic(G, '0', defaultCard.gameCardId, 'frontLine', 'hand');

      const event = G.turnHistory.events.find((e) => e.type === 'playedCard');
      expect(event).toMatchObject({
        cardId: defaultCard.gameCardId,
        apCostPaid: 1,
      });
    });

    it('defaults apCostPaid to 0 for effect play when neither options nor pendingPlayCard specifies cost', () => {
      const effectUnit = createTestCard({ gameCardId: 'free-effect-unit' });
      const G = createTestGameState({
        playerField: { ...createTestGameState().playerField, hand: [effectUnit] },
      });
      vi.mocked(triggerAbilities).mockReturnValue(false);

      playCardLogic(G, '0', effectUnit.gameCardId, 'frontLine', 'hand', {
        playMode: 'effect',
      });

      const event = G.turnHistory.events.find((e) => e.type === 'playedCard');
      expect(event).toMatchObject({
        cardId: effectUnit.gameCardId,
        apCostPaid: 0,
      });
    });

    it('inherits apCostPaid from G.pendingPlayCard when resolving pending play', () => {
      const pendingUnit = createTestCard({ gameCardId: 'pending-unit' });
      const G = createTestGameState({
        playerField: { ...createTestGameState().playerField, hand: [pendingUnit] },
        pendingPlayCard: {
          cardId: pendingUnit.gameCardId,
          playerId: '0',
          fromZone: 'hand',
          targetZone: 'frontLine',
          resting: false,
          apCostPaid: 0,
        },
      });
      vi.mocked(triggerAbilities).mockReturnValue(false);

      playCardLogic(G, '0', pendingUnit.gameCardId, 'frontLine', 'hand', {
        playMode: 'effect',
      });

      const event = G.turnHistory.events.find((e) => e.type === 'playedCard');
      expect(event).toMatchObject({
        cardId: pendingUnit.gameCardId,
        apCostPaid: 0,
      });
    });

    it('preserves apCostPaid onto pendingPlayCard during overflow and applies it on replacement completion', () => {
      const overflowCard = createTestCard({ gameCardId: 'overflow-unit', name: 'SampleDW SampleDX' });
      const G = createTestGameState({
        playerField: {
          ...createTestGameState().playerField,
          hand: [overflowCard],
          frontLine: [
            createTestCard({ gameCardId: 'f-1' }),
            createTestCard({ gameCardId: 'f-2' }),
            createTestCard({ gameCardId: 'f-3' }),
            createTestCard({ gameCardId: 'f-4' }),
          ],
        },
      });
      vi.mocked(triggerAbilities).mockReturnValue(false);

      // Play with apCostPaid: 0 onto full front line
      const result = playCardLogic(G, '0', overflowCard.gameCardId, 'frontLine', 'hand', {
        playMode: 'normal',
        apCostPaid: 0,
      });

      expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement' });
      expect(G.pendingPlayCard?.apCostPaid).toBe(0);

      // Complete replacement
      replaceFieldCard(G, 'f-1', G.pendingPlayCard?.resolutionDecision);

      const event = G.turnHistory.events.find(
        (e) => e.type === 'playedCard' && e.cardId === overflowCard.gameCardId,
      );
      expect(event).toMatchObject({
        cardId: overflowCard.gameCardId,
        apCostPaid: 0,
      });
    });
  });
});

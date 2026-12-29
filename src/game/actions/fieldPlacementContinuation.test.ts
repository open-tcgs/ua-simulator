import { describe, expect, it } from 'vitest';
import type { CardAbility } from '../../types/actions/publicTypes';
import type { MovedToZoneEvent } from '../../types/gameEvent/movedToZone';
import type { MoveToZoneAction } from '../../types/actions/families';
import { createTestCard, createTestGameState, GameTestDriver } from '../test';
import { moveToZoneHandler } from './moveToZone';
import {
  cancelFieldReplacement,
  cancelPendingPlayCard,
  replaceFieldCard,
  resolveCardPlacement,
} from '../effectResolver/logic/abilityMoves/placementOrchestration';

function setupMovementTrackingScenario(flow: string, occupants: number) {
  const driver = new GameTestDriver();
  driver.setLife('0', 5).setLife('1', 5);
  const replay = flow === 'declined replacement replay';
  const cancelled = flow === 'cancelled final target';
  const otherLine = flow === 'interrupted prefix';
  const ids = cancelled ? ['first'] : ['first', 'second'];
  const owner = replay ? '1' : '0';
  const destination = replay ? 'sidelined' : otherLine ? 'otherLine' : 'energyLine';
  const secondSource = otherLine ? 'energyLine' : cancelled ? 'hand' : 'frontLine';
  const ability: CardAbility = {
    id: 'track-arrivals',
    timing: 'activateMain',
    actions: [
      {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: destination,
        restrictions: {
          cardId: ['first', 'second'],
          zones: ['frontLine', 'energyLine', 'hand'],
          targetField: replay ? 'opponent' : 'self',
          minSelection: 2,
          maxSelection: 2,
        },
        saveResultAs: 'arrivals',
      },
      {
        type: 'chooseTarget',
        target: 'choice',
        count: 1,
        restrictions: { cardId: 'source', zones: ['frontLine'], targetField: 'self' },
        executeIfCount: { operator: '==', value: ids.length },
      },
      { type: 'moveToZone', target: 'lastMovedCard', destinationZone: 'hand' },
    ],
  };
  driver.addCard(createTestCard({ abilities: [ability] }), { id: 'source', zone: 'frontLine' });
  driver.addCard(createTestCard({ power: 2700, requiredEnergy: 2 }), {
    id: 'first',
    zone: 'frontLine',
    player: owner,
  });
  const second = createTestCard({ power: 3100, requiredEnergy: 3 });
  if (replay) {
    second.abilities = [
      {
        id: 'protect-second',
        timing: 'continuous',
        actions: [{ type: 'replacementEffect', effectType: 'sidelineHandCardInstead' }],
      },
    ];
    driver.addCard(createTestCard(), { id: 'replacement-payment', zone: 'hand', player: '1' });
  }
  driver.addCard(second, { id: 'second', zone: secondSource, player: owner });
  for (let i = 0; i < occupants - Number(otherLine); i++) {
    driver.addCard(createTestCard(), { id: `occupied-${i}`, zone: 'energyLine' });
  }
  return { driver, ability, owner, ids, secondSource, cancelled, replay } as const;
}

describe('moveToZone field-placement continuation', () => {
  it.each([
    { flow: 'immediate', occupants: 1, replacements: 0 },
    { flow: 'interrupted prefix', occupants: 4, replacements: 1 },
    { flow: 'interrupted suffix', occupants: 3, replacements: 1 },
    { flow: 'consecutive replacements', occupants: 4, replacements: 2 },
    { flow: 'declined replacement replay', occupants: 0, replacements: 0 },
    { flow: 'cancelled final target', occupants: 3, replacements: 0 },
  ])(
    'tracks the last committed arrival through $flow',
    async ({ flow, occupants, replacements }) => {
      const { driver, ability, owner, ids, secondSource, cancelled, replay } =
        setupMovementTrackingScenario(flow, occupants);
      await driver.activateMainAbility('source', ability.id);
      await driver.pickTargets(['first', 'second']);
      for (let i = 0; i < replacements; i++) {
        expect(driver.stage).toBe('pickFieldReplacement');
        await driver.pickFieldReplacement(`occupied-${i}`);
      }
      if (cancelled) {
        await driver.cancelFieldReplacement();
        await driver.cancelPlacement();
      }
      if (replay) await driver.declineMoveReplacement('1');

      const last = ids.at(-1)!;
      expect(driver.stage).toBe('pickAbilityTarget');
      expect(driver.resolution).toMatchObject({
        actionIndex: 1,
        lastActionResultCount: ids.length,
        lastMovedCardId: last,
        lastMovedCardSourceZone: cancelled ? 'frontLine' : secondSource,
        lastMovedCardCurrentBp: cancelled ? 2700 : 3100,
        lastMovedCardCurrentRequiredEnergy: cancelled ? 2 : 3,
        savedActionResults: { arrivals: ids },
        savedActionResultBps: {
          arrivals: cancelled ? { first: 2700 } : { first: 2700, second: 3100 },
        },
      });
      const arrivals = driver.G.turnHistory.events.filter(
        (event): event is MovedToZoneEvent =>
          event.type === 'movedToZone' && ['first', 'second'].includes(event.cardId),
      );
      expect(arrivals.map((event) => event.cardId)).toEqual(ids);
      expect(arrivals.at(-1)?.zoneChangeCause).toMatchObject({
        category: 'ability',
        sourceAbilityId: ability.id,
      });
      await driver.pickTargets(['source']);
      expect(driver.isInZone(last, 'hand', owner)).toBe(true);
      expect(
        driver.G.turnHistory.events.filter(
          (event) => event.type === 'movedToZone' && event.cardId === last && event.to === 'hand',
        ),
      ).toHaveLength(1);
    },
  );

  it.each([false, true])(
    'does not count an actual Energy Line arrival toward a requested sideline move (full = %s)',
    async (full) => {
      const driver = new GameTestDriver();
      driver.setLife('0', 5).setLife('1', 5);
      const ability: CardAbility = {
        id: 'redirected-sideline',
        timing: 'activateMain',
        actions: [
          {
            type: 'moveToZone',
            target: 'self',
            destinationZone: 'sidelined',
            saveResultAs: 'arrived',
          },
          { type: 'draw', count: 1, executeIfCount: { operator: '==', value: 1 } },
          {
            type: 'moveToZone',
            target: 'savedResult',
            resultKey: 'arrived',
            destinationZone: 'hand',
          },
        ],
      };
      driver.addCard(createTestCard({ abilities: [ability], power: 3000 }), {
        id: 'moving',
        zone: 'frontLine',
      });
      driver.addCard(createTestCard(), { id: 'redirector', zone: 'frontLine', player: '1' });
      driver.getSeed().fieldEffects.push({
        type: 'replacementEffect',
        effectType: 'sidelinedToEnergyLine',
        duration: 'turn',
        sourceCardId: 'redirector',
        playerId: '1',
      });
      driver.addCard(createTestCard(), { id: 'would-draw', zone: 'deck' });
      if (full)
        for (let i = 0; i < 4; i++) {
          driver.addCard(createTestCard(), { id: `energy-${i}`, zone: 'energyLine' });
        }
      await driver.activateMainAbility('moving', ability.id);
      if (full) {
        expect(driver.stage).toBe('pickFieldReplacement');
        expect(driver.G.pendingPlayCard?.fieldPlacementContinuation?.requestedDestination).toBe(
          'sidelined',
        );
        await driver.pickFieldReplacement('energy-0');
      }
      expect(driver.isInZone('moving', 'energyLine', '0')).toBe(true);
      expect(driver.isInZone('would-draw', 'deck', '0')).toBe(true);
      expect(driver.G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'movedToZone',
          cardId: 'moving',
          from: 'frontLine',
          to: 'energyLine',
          currentBpBeforeMove: 3000,
        }),
      );
      expect(driver.G.pendingPlayCard).toBeUndefined();
    },
  );

  it.each([
    { full: false, prohibited: false },
    { full: true, prohibited: false },
    { full: false, prohibited: true },
    { full: true, prohibited: true },
  ])(
    'makes movement admission independent of play restrictions and capacity ($full, $prohibited)',
    async ({ full, prohibited }) => {
      const driver = new GameTestDriver();
      driver.setLife('0', 5).setLife('1', 5);
      const ability: CardAbility = {
        id: 'line-movement',
        timing: 'activateMain',
        actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'energyLine' }],
      };
      driver.addCard(
        createTestCard({
          abilities: [ability],
          playRestrictions: [{ zone: 'energyLine', conditions: [{ type: 'isRaided' }] }],
          ...(prohibited ? { prohibitedFieldEntryZones: ['energyLine'] } : {}),
        }),
        { id: 'moving', zone: 'frontLine' },
      );
      if (full)
        for (let i = 0; i < 4; i++) {
          driver.addCard(createTestCard(), { id: `energy-${i}`, zone: 'energyLine' });
        }
      await driver.activateMainAbility('moving', ability.id);
      if (full && !prohibited) {
        expect(driver.stage).toBe('pickFieldReplacement');
        await driver.pickFieldReplacement('energy-0');
      }
      expect(driver.isInZone('moving', prohibited ? 'frontLine' : 'energyLine', '0')).toBe(true);
      expect(driver.G.pendingPlayCard).toBeUndefined();
      expect(driver.field('0').removal.map((card) => card.gameCardId)).toEqual(
        full && !prohibited ? ['energy-0'] : [],
      );
    },
  );

  it.each([
    { zone: 'life', location: 'top', atDestination: false, faceUp: false, count: 1 },
    { zone: 'life', location: 'top', atDestination: true, faceUp: true, count: 1 },
    { zone: 'life', location: 'top', atDestination: true, faceUp: false, count: 0 },
    { zone: 'deck', location: 'top', atDestination: false, faceUp: false, count: 1 },
    { zone: 'deck', location: 'top', atDestination: true, faceUp: false, count: 0 },
    { zone: 'deck', location: 'bottom', atDestination: false, faceUp: false, count: 1 },
    { zone: 'deck', location: 'bottom', atDestination: true, faceUp: false, count: 0 },
  ] as const)(
    'records only changes to ordered-zone placement ($zone, $location, $atDestination, $faceUp)',
    ({ zone, location, atDestination, faceUp, count }) => {
      const G = createTestGameState();
      const moving = createTestCard({ gameCardId: 'moving', visibility: 'hidden' });
      const other = createTestCard({ gameCardId: 'other', visibility: 'hidden' });
      const startAtBottom = (location === 'bottom') === atDestination;
      G.playerField[zone] = startAtBottom ? [moving, other] : [other, moving];
      expect(
        moveToZoneHandler(
          G,
          {
            type: 'moveToZone',
            target: 'self',
            destinationZone: zone,
            moveLocation: location,
            faceUpOnTop: faceUp,
          },
          'moving',
          '0',
          0,
        ),
      ).toBe(count);
      expect(G.playerField[zone].at(location === 'bottom' ? 0 : -1)).toMatchObject({
        gameCardId: 'moving',
        visibility: faceUp ? 'public' : 'hidden',
      });
      expect(G.turnHistory.events.filter((event) => event.type === 'movedToZone')).toHaveLength(
        count,
      );
    },
  );

  it('does not move a card back under its current host', () => {
    const G = createTestGameState();
    const child = createTestCard({ gameCardId: 'child', visibility: 'private' });
    const host = createTestCard({ gameCardId: 'host', cardsUnder: [child] });
    G.playerField.frontLine = [host];
    expect(
      moveToZoneHandler(
        G,
        {
          type: 'moveToZone',
          target: 'self',
          sourceZone: 'under',
          destinationZone: 'under',
        },
        host.gameCardId,
        '0',
        0,
      ),
    ).toBe(0);
    expect(host.cardsUnder).toEqual([child]);
    expect(G.turnHistory.events).toEqual([]);
  });

  it.each(['frontLine', 'under'] as const)(
    'resumes two cards from %s across consecutive replacements before its follow-up',
    async (origin) => {
      const ability: CardAbility = {
        id: 'public-batch-move',
        timing: 'activateMain',
        actions: [
          {
            type: 'moveToZone',
            target: 'choice',
            destinationZone: 'energyLine',
            saveResultAs: 'arrivals',
            ...(origin === 'under' ? { sourceZone: 'under', count: 'all' } : {}),
            restrictions: {
              zones: [origin],
              targetField: 'self',
              cardId: ['first', 'second'],
              minSelection: 2,
              maxSelection: 2,
            },
          },
          { type: 'draw', count: 1, executeIfCount: { operator: '==', value: 2 } },
        ],
      };
      const driver = new GameTestDriver();
      driver.setLife('0', 5).setLife('1', 5);
      const selectedIds = ['first', 'second'];
      const onPlayed: CardAbility = {
        id: 'draw-when-played',
        timing: 'onPlayed',
        actions: [{ type: 'draw', count: 1 }],
      };
      const cardsUnder =
        origin === 'under'
          ? selectedIds.map((gameCardId) =>
              createTestCard({ gameCardId, visibility: 'private', abilities: [onPlayed] }),
            )
          : [];
      driver.addCard(createTestCard({ abilities: [ability], cardsUnder }), {
        id: 'source',
        zone: 'frontLine',
      });
      if (origin === 'frontLine') {
        for (const id of selectedIds) {
          driver.addCard(createTestCard({ abilities: [onPlayed] }), { id, zone: 'frontLine' });
        }
      }
      for (let index = 0; index < 4; index++) {
        driver.addCard(createTestCard(), { id: `energy-${index}`, zone: 'energyLine' });
      }
      driver.addCard(createTestCard(), { id: 'follow-up', zone: 'deck' });
      driver.addCard(createTestCard(), { id: 'unexpected-on-play', zone: 'deck' });
      driver.addCard(createTestCard(), { id: 'unexpected-second-on-play', zone: 'deck' });
      await driver.activateMainAbility('source', ability.id);
      await driver.pickTargets(['first', 'second']);
      expect(driver.stage).toBe('pickFieldReplacement');
      const originalCause = driver.G.pendingPlayCard!.zoneChangeCause;
      expect(originalCause).toMatchObject({
        category: 'ability',
        timing: 'activateMain',
        sourceCardId: 'source',
        sourcePlayerId: '0',
        sourceAbilityId: ability.id,
        movementBatchId: expect.any(String),
      });
      const handBefore = driver.field('0').hand.length;
      await driver.pickFieldReplacement('energy-0');
      expect(driver.stage).toBe('pickFieldReplacement');
      expect(driver.G.pendingPlayCard!.cardId).toBe('second');
      expect(driver.G.pendingPlayCard!.zoneChangeCause).toEqual(originalCause);
      expect(driver.G.pendingPlayCard!.fieldPlacementContinuation!.movementCause).toEqual(
        originalCause,
      );
      expect(driver.resolution!.savedActionResults!.arrivals).toEqual(['first']);
      expect(driver.resolution!.actionIndex).toBe(0);
      expect(driver.field('0').hand).toHaveLength(handBefore);
      await driver.pickFieldReplacement('energy-1');
      expect(driver.G.pendingPlayCard).toBeUndefined();
      expect(driver.resolution).toBeFalsy();
      expect(driver.field('0').hand).toHaveLength(handBefore + 1);
      expect(driver.field('0').energyLine.map((card) => card.gameCardId)).toEqual([
        'energy-2',
        'energy-3',
        'first',
        'second',
      ]);
      const movements = driver.G.turnHistory.events
        .filter((event) => event.type === 'movedToZone')
        .filter((event) => ['first', 'second'].includes(event.cardId));
      expect(movements).toHaveLength(2);
      for (const movement of movements) {
        expect(movement.zoneChangeCause).toEqual(originalCause);
      }
      expect(
        driver.G.turnHistory.events
          .filter((event) => event.type === 'playedCard')
          .filter((event) => selectedIds.includes(event.cardId)),
      ).toEqual([]);
      if (origin === 'under') expect(driver.findCard('source')!.cardsUnder).toEqual([]);
    },
  );

  it('does not count or save a card already in the destination', () => {
    const card = createTestCard({ gameCardId: 'already-in-line' });
    const G = createTestGameState();
    G.playerField.energyLine.push(card);
    G.activeResolution = { playerId: '0', sourceCardId: card.gameCardId };
    const eventCountBefore = G.turnHistory.events.length;
    expect(
      moveToZoneHandler(
        G,
        {
          type: 'moveToZone',
          target: 'self',
          destinationZone: 'energyLine',
          saveResultAs: 'moves',
        },
        card.gameCardId,
        '0',
        0,
      ),
    ).toBe(0);
    expect(G.activeResolution.savedActionResults?.moves).toEqual([]);
    expect(G.turnHistory.events).toHaveLength(eventCountBefore);
  });

  it('resumes every selected target once and advances the interrupted action after replacements', () => {
    const source = createTestCard({ gameCardId: 'source', restForDuration: 0 });
    const first = createTestCard({ gameCardId: 'first' });
    const second = createTestCard({ gameCardId: 'second' });
    const occupiedEnergy = Array.from({ length: 3 }, (_, index) =>
      createTestCard({ gameCardId: `energy-${index}` }),
    );
    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'choice',
      chosenTargets: [first.gameCardId, second.gameCardId],
      destinationZone: 'energyLine',
    };
    const ability: CardAbility = {
      id: 'move-two-then-rest',
      timing: 'onPlayed' as const,
      description: 'Move two cards, then rest this card.',
      actions: [
        action,
        {
          type: 'switchState' as const,
          target: 'self' as const,
          state: 'resting' as const,
          executeIfCount: { operator: '==', value: 2 },
        },
      ],
    };
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        frontLine: [source],
      },
      playerTwoField: {
        ...createTestGameState().playerTwoField,
        frontLine: [first, second],
        energyLine: occupiedEnergy,
      },
      activeResolution: {
        ability,
        actionIndex: 0,
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        sourceCardId: source.gameCardId,
      },
      pendingAbilities: [{ ability, playerId: '0', sourceCardId: source.gameCardId }],
    });

    expect(moveToZoneHandler(G, action, source.gameCardId, '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
    });
    expect(G.playerTwoField.energyLine.map((card) => card.gameCardId)).toContain(first.gameCardId);
    expect(G.pendingPlayCard?.cardId).toBe(second.gameCardId);
    expect(G.pendingPlayCard?.fieldPlacementContinuation).toMatchObject({
      remainingTargetIds: [],
      runningCount: 1,
    });

    replaceFieldCard(G, occupiedEnergy[0].gameCardId, G.pendingPlayCard?.resolutionDecision);

    expect(G.playerTwoField.energyLine.map((card) => card.gameCardId)).toEqual(
      expect.arrayContaining([first.gameCardId, second.gameCardId]),
    );
    expect(G.playerTwoField.frontLine).toEqual([]);
    expect(source.restForDuration).toBe(1);
    expect(G.pendingPlayCard).toBeUndefined();
  });

  it('completes a self field move once after replacing a full destination line', () => {
    const source = createTestCard({ gameCardId: 'source', restForDuration: 0 });
    const occupiedEnergy = Array.from({ length: 4 }, (_, index) =>
      createTestCard({ gameCardId: `energy-${index}` }),
    );
    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'self',
      destinationZone: 'energyLine',
    };
    const ability: CardAbility = {
      id: 'self-move-then-rest',
      timing: 'onPlayed' as const,
      description: 'Move this card, then rest it.',
      actions: [
        action,
        { type: 'switchState' as const, target: 'self' as const, state: 'resting' as const },
      ],
    };
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        frontLine: [source],
        energyLine: occupiedEnergy,
      },
      activeResolution: {
        ability,
        actionIndex: 0,
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        sourceCardId: source.gameCardId,
      },
      pendingAbilities: [{ ability, playerId: '0', sourceCardId: source.gameCardId }],
    });

    expect(moveToZoneHandler(G, action, source.gameCardId, '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
    });
    replaceFieldCard(G, occupiedEnergy[0].gameCardId, G.pendingPlayCard?.resolutionDecision);

    expect(G.playerField.frontLine).toEqual([]);
    expect(
      G.playerField.energyLine.filter((card) => card.gameCardId === source.gameCardId),
    ).toHaveLength(1);
    expect(source.restForDuration).toBe(1);
  });

  it('rejects redirected placement and skips a cancelled hand-origin move', () => {
    const source = createTestCard({ gameCardId: 'source', restForDuration: 0 });
    const moving = createTestCard({ gameCardId: 'moving' });
    const occupiedEnergy = Array.from({ length: 4 }, (_, index) =>
      createTestCard({ gameCardId: `energy-${index}` }),
    );
    const action: MoveToZoneAction = {
      type: 'moveToZone',
      target: 'choice',
      chosenTargets: [moving.gameCardId],
      destinationZone: 'energyLine',
      saveResultAs: 'arrivals',
    };
    const ability: CardAbility = {
      id: 'hand-move-then-rest',
      timing: 'onPlayed' as const,
      description: 'Move a hand card, then rest this card.',
      actions: [
        action,
        {
          type: 'switchState' as const,
          target: 'self' as const,
          state: 'resting' as const,
          executeIfCount: { operator: '==', value: 1 },
        },
      ],
    };
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        frontLine: [source],
        hand: [moving],
        energyLine: occupiedEnergy,
      },
      activeResolution: {
        ability,
        actionIndex: 0,
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        sourceCardId: source.gameCardId,
      },
      pendingAbilities: [{ ability, playerId: '0', sourceCardId: source.gameCardId }],
    });

    moveToZoneHandler(G, action, source.gameCardId, '0', 0);
    const decision = G.pendingPlayCard?.resolutionDecision;
    expect(G.pendingPlayCard?.fieldPlacementContinuation).toBeDefined();
    expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('INVALID_MOVE');
    expect(G.activeResolution?.savedActionResults?.arrivals).toEqual([]);

    expect(cancelFieldReplacement(G, decision)).not.toBe('INVALID_MOVE');
    expect(G.pendingPlayCard?.validDestinations).toEqual(['energyLine']);
    expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('INVALID_MOVE');
    expect(cancelPendingPlayCard(G, '0')).not.toBe('INVALID_MOVE');
    expect(G.playerField.hand).toContain(moving);
    expect(G.playerField.energyLine).toEqual(occupiedEnergy);
    expect(source.restForDuration).toBe(0);
    expect(G.pendingPlayCard).toBeUndefined();
  });
});

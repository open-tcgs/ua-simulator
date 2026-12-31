import { describe, expect, it } from 'vitest';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../test/factories';
import { matchesRestrictions } from '../effectResolver/queries/matchesRestrictions';
import { getLastKnownFieldRequiredEnergy } from '../effectResolver/queries/getLastKnownFieldRequiredEnergy';
import { executeAttachment, executeMovement, executeSwap, moveCard } from './movement';
import { transferDeckDraw } from './piles';
import { extractWindowCards, placeSelectedWindowCards } from './windows';

describe('typed movement boundary', () => {
  it('retains the field requirement when a play-discounted character returns to hand', () => {
    const card = createTestCard({
      gameCardId: 'leaving',
      requiredEnergy: 4,
      abilities: [
        createTestAbility({
          timing: 'continuous',
          actions: [
            {
              type: 'reduceRequiredEnergy',
              target: 'self',
              amount: 1,
              appliesTo: ['play'],
            },
          ],
        }),
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({ energyLine: [card] }),
    });
    const context = { G, playerId: '0' };
    const bounds = { energyMin: 4, effectiveRequiredEnergyMin: 4 };
    expect(matchesRestrictions(card, bounds, context)).toBe(true);
    executeMovement(G, {
      cardId: 'leaving',
      destination: { zone: 'hand' },
      cause: { category: 'ability', sourceCardId: 'effect' },
    });
    const effectiveEnergy = getLastKnownFieldRequiredEnergy(G, 'leaving');
    expect(effectiveEnergy).toBe(4);
    expect(matchesRestrictions(card, bounds, { ...context, effectiveEnergy })).toBe(true);
    expect(matchesRestrictions(card, { effectiveRequiredEnergyMax: 3 }, context)).toBe(true);
  });

  it('records prior field values and queues temporary departure abilities before cleanup', () => {
    const leaving = createTestCard({
      gameCardId: 'leaving',
      power: 3000,
      requiredEnergy: 2,
      restForDuration: 2,
      tempBP: 1000,
      tempAbilities: [
        createTestAbility({
          id: 'temporary-departure',
          timing: 'onLeavesField',
          actions: [{ type: 'draw', count: 1 }],
        }),
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({ energyLine: [leaving], energyAvailable: 1 }),
    });
    const result = executeMovement(G, {
      cardId: 'leaving',
      destination: { zone: 'hand' },
      cause: { category: 'ability', sourceCardId: 'effect' },
    });

    expect(result).toMatchObject({
      kind: 'moved',
      movement: {
        event: {
          from: 'energyLine',
          to: 'hand',
          currentBpBeforeMove: 4000,
          currentRequiredEnergyBeforeMove: 2,
        },
      },
    });
    expect(G.pendingAbilities).toMatchObject([
      {
        ability: { id: 'temporary-departure' },
        context: { previousZone: 'energyLine', destinationZone: 'hand' },
      },
    ]);
    expect(G.playerField.energyAvailable).toBe(0);
    expect(G.playerField.hand).toMatchObject([
      {
        gameCardId: 'leaving',
        restForDuration: 1,
        tempBP: 0,
        tempAbilities: [],
        visibility: 'private',
      },
    ]);
  });

  it('keeps freeze during a move between field lines', () => {
    const card = createTestCard({ gameCardId: 'frozen', restForDuration: 2 });
    const G = createTestGameState({ playerField: createTestField({ energyLine: [card] }) });

    expect(
      executeMovement(G, {
        cardId: 'frozen',
        destination: { zone: 'frontLine' },
        cause: { category: 'ability', sourceCardId: 'effect' },
      }),
    ).toMatchObject({ kind: 'moved' });

    expect(G.playerField.frontLine).toMatchObject([{ gameCardId: 'frozen', restForDuration: 2 }]);
  });

  it('clears freeze on the stored attachment', () => {
    const card = createTestCard({ gameCardId: 'frozen', restForDuration: 2 });
    const host = createTestCard({ gameCardId: 'host' });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [card, host] }) });

    expect(executeAttachment(G, { cardId: 'frozen', hostId: 'host' })).toMatchObject({
      kind: 'moved',
    });
    expect(host.cardsUnder).toMatchObject([
      { gameCardId: 'frozen', restForDuration: 1, visibility: 'private' },
    ]);
  });

  it('clears freeze when explicit visibility creates a destination copy', () => {
    const card = createTestCard({ gameCardId: 'frozen', restForDuration: 2 });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [card] }) });

    expect(
      executeMovement(G, { cardId: 'frozen', destination: { zone: 'hand', visibility: 'public' } }),
    ).toMatchObject({ kind: 'moved' });
    expect(G.playerField.hand).toMatchObject([
      { gameCardId: 'frozen', restForDuration: 1, visibility: 'public' },
    ]);
  });

  it('clears freeze on a character moved to life face up', () => {
    const card = createTestCard({ gameCardId: 'frozen', restForDuration: 2 });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [card] }) });

    moveCard(G, 'frozen', 'life', undefined, undefined, undefined, 'top', true);

    expect(G.playerField.frontLine).toEqual([]);
    expect(G.playerField.life).toMatchObject([
      { gameCardId: 'frozen', restForDuration: 1, visibility: 'public' },
    ]);
  });

  it('supplies original host and visibility facts to an under-card hand entry', () => {
    const child = createTestCard({ gameCardId: 'child', visibility: 'private' });
    const host = createTestCard({
      gameCardId: 'host',
      name: 'Attachment Host',
      requiredEnergy: 3,
      cardsUnder: [child],
      abilities: [
        createTestAbility({
          id: 'under-to-hand',
          timing: 'onUnderCardAddedToHand',
          actions: [{ type: 'draw', count: 1 }],
        }),
      ],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [host] }) });
    const result = executeMovement(G, {
      cardId: 'child',
      destination: { zone: 'hand' },
      cause: { category: 'ability', sourceCardId: 'effect' },
    });

    expect(result).toMatchObject({
      kind: 'moved',
      movement: {
        from: { zone: 'under', parentCardId: 'host' },
        actualZone: 'hand',
        event: { fromHost: { name: 'Attachment Host', baseRequiredEnergy: 3 } },
      },
    });
    expect(host.cardsUnder).toEqual([]);
    expect(G.playerField.hand).toMatchObject([{ gameCardId: 'child', visibility: 'private' }]);
    expect([...G.pendingAbilities, ...G.triggerBuffer]).toMatchObject([
      {
        sourceCardId: 'host',
        context: {
          underCardMovement: {
            cardId: 'child',
            hostCardId: 'host',
            hostOwnerId: '0',
            hostZone: 'frontLine',
            previousVisibility: 'private',
            to: 'hand',
          },
        },
      },
    ]);
  });

  it('keeps the former field host identity and face-down state when the stack splits', () => {
    const child = createTestCard({ gameCardId: 'child', visibility: 'hidden' });
    const host = createTestCard({
      gameCardId: 'host',
      name: 'Former Name',
      aliases: ['Former Alias'],
      cardsUnder: [child],
    });
    const watcher = createTestCard({
      gameCardId: 'watcher',
      abilities: [
        createTestAbility({
          id: 'watch-departure',
          timing: 'onSidelined',
          conditions: [
            { type: 'isNotSource' },
            { type: 'zoneCheck', checkProperty: 'previousZone', value: 'under' },
            { type: 'underCardMovementEvent', to: 'sidelined', previousVisibility: 'private' },
          ],
          actions: [{ type: 'draw', count: 1 }],
        }),
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [host, watcher] }),
    });

    expect(executeMovement(G, { cardId: 'host', destination: { zone: 'hand' } })).toMatchObject({
      kind: 'moved',
    });
    host.name = 'Changed Name';
    host.aliases?.push('Changed Alias');
    expect(G.playerField.sidelined).toMatchObject([{ gameCardId: 'child', visibility: 'public' }]);
    expect([...G.pendingAbilities, ...G.triggerBuffer]).toMatchObject([
      {
        sourceCardId: 'watcher',
        context: {
          triggeringCardId: 'child',
          underCardMovement: {
            cardId: 'child',
            hostCardId: 'host',
            hostOwnerId: '0',
            hostZone: 'frontLine',
            hostCardSnapshot: {
              name: 'Former Name',
              effectiveName: 'Former Name',
              aliases: ['Former Alias'],
              type: 'character',
            },
            previousVisibility: 'hidden',
            from: 'under',
            to: 'sidelined',
            destinationOwnerId: '0',
          },
        },
      },
    ]);
  });

  it('buffers a single onSidelined observer for a direct under-card move', () => {
    const host = createTestCard({
      gameCardId: 'host',
      cardsUnder: [createTestCard({ gameCardId: 'child', visibility: 'private' })],
    });
    const watcher = createTestCard({
      gameCardId: 'watcher',
      abilities: [
        createTestAbility({
          timing: 'onSidelined',
          conditions: [
            { type: 'isNotSource' },
            { type: 'zoneCheck', checkProperty: 'previousZone', value: 'under' },
          ],
          actions: [{ type: 'draw', count: 1 }],
        }),
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [host, watcher] }),
    });

    expect(
      executeMovement(G, { cardId: 'child', destination: { zone: 'sidelined' } }),
    ).toMatchObject({ kind: 'moved' });
    expect(G.pendingAbilities).toEqual([]);
    expect(G.triggerBuffer).toMatchObject([
      { sourceCardId: 'watcher', context: { triggeringCardId: 'child' } },
    ]);
  });

  it.each(['missing', 'root', 'child'])(
    'rejects invalid host %s before extracting a stack',
    (hostId) => {
      const child = createTestCard({ gameCardId: 'child', visibility: 'private' });
      const root = createTestCard({ gameCardId: 'root', cardsUnder: [child], restForDuration: 2 });
      const G = createTestGameState({ playerField: createTestField({ frontLine: [root] }) });

      expect(executeAttachment(G, { cardId: 'root', hostId })).toEqual({
        kind: 'invalid',
        reason: 'invalidAttachment',
      });
      expect(G.playerField.frontLine).toEqual([root]);
      expect(root.restForDuration).toBe(2);
      expect(root.cardsUnder).toEqual([child]);
      expect(G.turnHistory.events).toEqual([]);
    },
  );

  it('rejects moving an attachment under its current host', () => {
    const child = createTestCard({ gameCardId: 'child', visibility: 'private' });
    const root = createTestCard({ gameCardId: 'root', cardsUnder: [child] });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [root] }) });

    expect(executeAttachment(G, { cardId: 'child', hostId: 'root' })).toEqual({
      kind: 'invalid',
      reason: 'invalidAttachment',
    });
    expect(root.cardsUnder).toEqual([child]);
    expect(G.turnHistory.events).toEqual([]);
  });

  it.each(['hand-host', 'nested-host'])('rejects an unsearchable attachment host %s', (hostId) => {
    const child = createTestCard({ gameCardId: 'nested-host' });
    const host = createTestCard({ gameCardId: 'top-level', cardsUnder: [child] });
    const handHost = createTestCard({ gameCardId: 'hand-host' });
    const source = createTestCard({ gameCardId: 'source' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [host, source], hand: [handHost] }),
    });
    const before = structuredClone(G);

    expect(executeAttachment(G, { cardId: 'source', hostId })).toEqual({
      kind: 'invalid',
      reason: 'invalidAttachment',
    });
    expect(G).toEqual(before);
  });

  it.each(['deck', 'life'] as const)(
    'restores detached %s cards in their original order when the selected host is missing',
    (sourceZone) => {
      const sourceCard = createTestCard({ gameCardId: 'different-live-source' });
      const originalPile = ['bottom', 'middle', 'top'].map((gameCardId) =>
        createTestCard({ gameCardId, visibility: 'private' }),
      );
      const G = createTestGameState({
        playerField: createTestField({ frontLine: [sourceCard], [sourceZone]: originalPile }),
      });
      const exposed = extractWindowCards(G, { playerId: '0', sourceZone, count: 2 })!;
      const originalCardIds = exposed.map((card) => card.gameCardId);

      expect(
        placeSelectedWindowCards(G, {
          playerId: '0',
          sourceZone,
          destination: 'under',
          sourceCardId: sourceCard.gameCardId,
          destinationCardId: 'stale-host',
          cards: exposed.slice().reverse(),
          originalCardIds,
        }),
      ).toEqual([]);
      expect(G.playerField[sourceZone].map((card) => card.gameCardId)).toEqual([
        'bottom',
        'middle',
        'top',
      ]);
      expect(sourceCard.cardsUnder ?? []).toEqual([]);
      expect(G.turnHistory.events).toEqual([]);
    },
  );

  it('restores rejected bottom-window moves to their original end and order', () => {
    const deck = ['bottom', 'middle', 'top'].map((gameCardId) =>
      createTestCard({ gameCardId, visibility: gameCardId === 'top' ? 'public' : 'hidden' }),
    );
    const G = createTestGameState({ playerField: createTestField({ deck }) });
    const cards =
      extractWindowCards(G, {
        playerId: '0',
        sourceZone: 'deck',
        sourceEdge: 'bottom',
        count: 2,
      }) ?? [];
    expect(cards.map((card) => card.gameCardId)).toEqual(['bottom', 'middle']);
    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual(['top']);
    const placed = placeSelectedWindowCards(G, {
      cards: [...cards].reverse(),
      originalCardIds: ['bottom', 'middle'],
      playerId: '0',
      sourceZone: 'deck',
      sourceEdge: 'bottom',
      destination: 'under',
      destinationCardId: 'unavailable',
    });
    expect(placed).toEqual([]);
    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual(['bottom', 'middle', 'top']);
    expect(G.playerField.deck.at(-1)?.visibility).toBe('public');
  });

  it.each(['deck', 'life'] as const)(
    'queues removal triggers with the %s origin and the ability controller',
    (sourceZone) => {
      const card = createTestCard({
        gameCardId: 'removed',
        visibility: 'hidden',
        abilities: [
          createTestAbility({
            id: 'removal-trigger',
            timing: 'onRemoved',
            actions: [{ type: 'draw', count: 1 }],
          }),
        ],
      });
      const source = createTestCard({ gameCardId: 'source' });
      const G = createTestGameState({
        playerField: createTestField({ frontLine: [source] }),
        playerTwoField: createTestField({ [sourceZone]: [card] }),
      });
      G.activeResolution = {
        playerId: '0',
        sourceCardId: source.gameCardId,
        ability: createTestAbility({ id: 'window', timing: 'onPlayed' }),
      };
      const cards = extractWindowCards(G, { playerId: '1', sourceZone, count: 1 })!;
      placeSelectedWindowCards(G, {
        playerId: '1',
        destination: 'removal',
        sourceZone,
        sourceCardId: source.gameCardId,
        cards,
        originalCardIds: [card.gameCardId],
      });

      expect(G.playerTwoField.removal).toMatchObject([
        { gameCardId: 'removed', visibility: 'public' },
      ]);
      const causes = {
        category: 'ability',
        sourceCardId: 'source',
        sourcePlayerId: '0',
        sourceAbilityId: 'window',
        timing: 'onPlayed',
      };
      expect(G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'movedToZone',
          from: sourceZone,
          to: 'removal',
          playerId: '1',
          zoneChangeCause: causes,
        }),
      );
      const triggers = G.triggerBuffer.filter(
        (pending) => pending.ability.id === 'removal-trigger',
      );
      expect(G.pendingAbilities.map((pending) => pending.ability.id)).not.toContain('removal-trigger');
      expect(triggers).toMatchObject([
        {
          playerId: '1',
          sourceCardId: 'removed',
          context: {
            reason: 'ability',
            previousZone: sourceZone,
            destinationZone: 'removal',
            zoneChangeCause: causes,
          },
        },
      ]);
    },
  );

  it('draws from the bottom and records the last card drawn without touching the exposed top', () => {
    const field = createTestField({
      deck: ['bottom', 'middle', 'top'].map((gameCardId) =>
        createTestCard({ gameCardId, visibility: gameCardId === 'top' ? 'public' : 'hidden' }),
      ),
    });
    expect(
      transferDeckDraw(field, { destination: 'hand', requestedCount: 2, sourceEdge: 'bottom' }),
    ).toEqual({ count: 2, lastDrawn: { cardId: 'middle', sourceVisibility: 'hidden' } });
    expect(field.hand.map((card) => card.gameCardId)).toEqual(['bottom', 'middle']);
    expect(field.deck).toMatchObject([{ gameCardId: 'top', visibility: 'public' }]);
  });

  it('reports both final swap slots with their original attributed events', () => {
    const front = createTestCard({ gameCardId: 'front', power: 3000 });
    const energy = createTestCard({ gameCardId: 'energy', power: 2000 });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [front], energyLine: [energy] }),
    });
    const cause = { category: 'ability', movementBatchId: 'swap', sourceCardId: 'source' } as const;
    expect(executeSwap(G, { cardIds: ['front', 'missing'], cause })).toEqual({ kind: 'invalid' });
    expect(G.turnHistory.events).toEqual([]);

    const result = executeSwap(G, { cardIds: ['front', 'energy'], cause });

    expect(result).toMatchObject({
      kind: 'swapped',
      cards: [
        {
          cardId: 'front',
          from: { playerId: '0', zone: 'frontLine', index: 0 },
          to: { playerId: '0', zone: 'energyLine', index: 0 },
          event: { cardId: 'front', currentBpBeforeMove: 3000, zoneChangeCause: cause },
        },
        {
          cardId: 'energy',
          from: { playerId: '0', zone: 'energyLine', index: 0 },
          to: { playerId: '0', zone: 'frontLine', index: 0 },
          event: { cardId: 'energy', currentBpBeforeMove: 2000, zoneChangeCause: cause },
        },
      ],
    });
    expect(G.playerField.frontLine).toEqual([energy]);
    expect(G.playerField.energyLine).toEqual([front]);
  });

  it.each(['restricted entry', 'non-field pair', 'different owners'] as const)(
    'rejects a swap with %s before writing state or events',
    (scenario) => {
      const first = createTestCard({ gameCardId: 'first' });
      const second = createTestCard({ gameCardId: 'second' });
      const G = createTestGameState();
      if (scenario === 'non-field pair') {
        G.playerField.hand = [first];
        G.playerField.deck = [second];
      } else {
        G.playerField.frontLine = [first];
        if (scenario === 'restricted entry') {
          second.prohibitedFieldEntryZones = ['frontLine'];
          G.playerField.energyLine = [second];
        } else {
          G.playerTwoField.energyLine = [second];
        }
      }
      const before = structuredClone(G);
      expect(
        executeSwap(G, { cardIds: ['first', 'second'], cause: { category: 'ability' } }),
      ).toEqual({ kind: 'invalid' });
      expect(G).toEqual(before);
    },
  );

  it('reports the real redirected destination and prior field values', () => {
    const target = createTestCard({
      gameCardId: 'target',
      power: 4000,
      requiredEnergy: 2,
      abilities: [
        createTestAbility({
          timing: 'continuous',
          departureReplacement: {
            destinationZone: 'hand',
            excludedDestinations: ['hand'],
            sourceOwner: 'opponent',
          },
        }),
      ],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [target] }) });
    const result = executeMovement(G, {
      cardId: 'target',
      destination: { zone: 'sidelined' },
      sourceCardId: 'opponent-effect',
      cause: { category: 'ability', sourcePlayerId: '1', sourceCardId: 'opponent-effect' },
    });
    expect(result).toMatchObject({
      kind: 'moved',
      movement: {
        from: { playerId: '0', zone: 'frontLine', index: 0 },
        requestedZone: 'sidelined',
        actualZone: 'hand',
        event: {
          type: 'movedToZone',
          cardId: 'target',
          to: 'hand',
          currentBpBeforeMove: 4000,
          currentRequiredEnergyBeforeMove: 2,
          zoneChangeCause: { sourcePlayerId: '1', sourceCardId: 'opponent-effect' },
        },
      },
    });
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['target']);
    expect(G.turnHistory.events.map((event) => event.type)).toEqual(['movedToZone']);
  });

  it('rejects a stale origin without moving a card at its new location', () => {
    const target = createTestCard({ gameCardId: 'target' });
    const G = createTestGameState({ playerField: createTestField({ hand: [target] }) });
    expect(
      executeMovement(G, {
        cardId: 'target',
        destination: { zone: 'sidelined' },
        expectedSource: { playerId: '0', zone: 'frontLine', index: 0 },
      }),
    ).toEqual({ kind: 'invalid', reason: 'staleSource' });
    expect(G.playerField.hand).toEqual([target]);
    expect(G.turnHistory.events).toEqual([]);
  });

  it('rechecks field capacity and restrictions on the same request', () => {
    const target = createTestCard({ gameCardId: 'target' });
    const G = createTestGameState({
      playerField: createTestField({
        hand: [target],
        frontLine: Array.from({ length: 4 }, (_, index) =>
          createTestCard({ gameCardId: `occupant-${index}` }),
        ),
      }),
    });
    const request = {
      cardId: 'target',
      destination: { zone: 'frontLine' },
      cause: { category: 'rule' },
    } as const;
    expect(executeMovement(G, request)).toMatchObject({
      kind: 'pending',
      resolution: { status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement' },
    });
    expect(G.turnHistory.events).toEqual([]);
    expect(G.playerField.hand).toEqual([target]);

    G.pendingPlayCard = undefined;
    G.playerField.frontLine.pop();
    target.prohibitedFieldEntryZones = ['frontLine'];
    expect(executeMovement(G, request)).toEqual({ kind: 'prevented' });
    expect(G.turnHistory.events).toEqual([]);
    delete target.prohibitedFieldEntryZones;
    expect(executeMovement(G, request)).toMatchObject({ kind: 'moved' });
    expect(G.playerField.frontLine.at(-1)?.gameCardId).toBe('target');
  });

  it('reports a prevention and a no-op without producing movement events', () => {
    const site = createTestCard({ gameCardId: 'site', type: 'site' });
    const G = createTestGameState({ playerField: createTestField({ hand: [site] }) });
    expect(executeMovement(G, { cardId: 'site', destination: { zone: 'frontLine' } })).toEqual({
      kind: 'prevented',
    });
    expect(executeMovement(G, { cardId: 'site', destination: { zone: 'none' } })).toEqual({
      kind: 'noOp',
    });
    expect(G.turnHistory.events).toEqual([]);
  });
});

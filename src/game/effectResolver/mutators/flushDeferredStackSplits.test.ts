import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { deferredSidelineHost } from '../../movement/stackTopology';
import { flushDeferredStackSplits } from './flushDeferredStackSplits';

describe('flushDeferredStackSplits', () => {
  it('keeps the last committed field identity through an earlier observer and rejects stale copies', () => {
    const G = createTestGameState();
    const host = createTestCard({ gameCardId: 'departed', name: 'Current name' });
    G.playerField.sidelined = [host];
    const snapshot = {
      name: 'Printed name',
      effectiveName: 'Field name',
      aliases: ['Old alias'],
      cardNumber: 'TEST',
      type: 'character' as const,
    };
    G.turnHistory.events.push({
      type: 'sidelined',
      cardId: 'departed',
      playerId: '0',
      from: 'frontLine',
      cardSnapshot: snapshot,
    });
    expect(deferredSidelineHost(G, 'departed')).toBeUndefined();
    G.pendingAbilities.push(
      {
        sourceCardId: 'observer',
        playerId: '0',
        ability: { id: 'first', timing: 'onSidelined', actions: [] },
      },
      {
        sourceCardId: 'departed',
        playerId: '0',
        context: { playerId: '0', triggeringCardId: 'departed' },
        ability: {
          id: 'second',
          timing: 'onSidelined',
          actions: [
            {
              type: 'moveToZone',
              sourceZone: 'under',
              target: 'self',
              destinationZone: 'hand',
              count: 1,
            },
          ],
        },
      },
    );
    flushDeferredStackSplits(G);
    G.pendingAbilities.shift();
    expect(deferredSidelineHost(G, 'departed')).toEqual({
      hostCardId: 'departed',
      hostZone: 'frontLine',
      hostOwnerId: '0',
      hostCardSnapshot: snapshot,
    });
    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'departed',
      playerId: '0',
      from: 'hand',
      to: 'sidelined',
      phase: 'main',
    });
    expect(deferredSidelineHost(G, 'departed')).toBeUndefined();
  });
  it('waits for a queued source recovery when an earlier observer finishes', () => {
    const G = createTestGameState();
    const host = createTestCard({
      gameCardId: 'departed',
      cardsUnder: [createTestCard({ gameCardId: 'private-leftover', visibility: 'private' })],
    });
    G.playerField.sidelined = [host];
    G.pendingAbilities = [
      {
        sourceCardId: 'departed',
        playerId: '0',
        ability: {
          id: 'observer',
          timing: 'onSidelined',
          actions: [{ type: 'draw', count: 1 }],
        },
      },
      {
        sourceCardId: 'departed',
        playerId: '0',
        context: { playerId: '0', triggeringCardId: 'departed' },
        ability: {
          id: 'recovery',
          timing: 'onSidelined',
          actions: [
            { type: 'moveToZone', sourceZone: 'under', target: 'choice', destinationZone: 'hand' },
          ],
        },
      },
    ];
    flushDeferredStackSplits(G);
    expect(host.cardsUnder?.[0].visibility).toBe('private');
    expect(G.playerField.sidelined).toHaveLength(1);

    G.pendingAbilities.shift();
    flushDeferredStackSplits(G);
    expect(host.cardsUnder).toEqual([]);
    expect(G.playerField.sidelined[1]).toMatchObject({
      gameCardId: 'private-leftover',
      visibility: 'public',
    });
  });

  it('dumps leftover under-cards from a sidelined host when its resolution ends', () => {
    const G = createTestGameState();
    const host = createTestCard({ gameCardId: 'attachmentMover-flush' });
    host.cardsUnder = [
      { ...createTestCard({ gameCardId: 'attachmentMover-flush-tucked' }), visibility: 'private' },
    ];
    G.playerField.sidelined = [host];
    G.pendingAbilities = [
      {
        ability: {
          id: 'attachmentMover-flush-retrieve',
          timing: 'activateMain',
          actions: [
            { type: 'moveToZone', sourceZone: 'under', target: 'self', destinationZone: 'hand' },
          ],
        },
        sourceCardId: 'attachmentMover-flush',
        playerId: '0',
        deferredStackSplits: ['attachmentMover-flush'],
      },
    ];

    flushDeferredStackSplits(G);

    expect(G.playerField.sidelined.map((c) => c.gameCardId)).toEqual([
      'attachmentMover-flush',
      'attachmentMover-flush-tucked',
    ]);
    expect(
      G.playerField.sidelined.find((c) => c.gameCardId === 'attachmentMover-flush')?.cardsUnder,
    ).toEqual([]);
  });

  it('does not dump a field raid stack', () => {
    const G = createTestGameState();
    const host = createTestCard({
      gameCardId: 'raid-host',
      isRaided: true,
      raidedCard: 'raid-base',
    });
    host.cardsUnder = [createTestCard({ gameCardId: 'raid-base' })];
    G.playerField.frontLine = [host];
    G.activeResolution = { sourceCardId: 'raid-host' };

    flushDeferredStackSplits(G);

    expect(G.playerField.frontLine[0]?.cardsUnder?.map((c) => c.gameCardId)).toEqual(['raid-base']);
    expect(G.playerField.sidelined).toEqual([]);
  });
});

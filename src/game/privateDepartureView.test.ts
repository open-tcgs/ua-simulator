import { embeddedTestCard } from './test/builders';
import { describe, expect, it } from 'vitest';
import {
  createTestAbility,
  createTestCard,
  createTestCtx,
  createTestGameState,
} from './test/factories';
import { testGame } from './test/testGame';
import type { TriggerContext } from './effectResolver/types';

function departureContext(): TriggerContext {
  return {
    playerId: '0',
    previousPlayerId: '0',
    triggeringCardId: 'departed-host',
    triggeringCardPreviousState: {
      isRaided: true,
      raidBaseCardId: 'public-base',
      raidBaseAbilities: [createTestAbility({ id: 'public-base-ability' })],
      privateUnderCardIds: ['secret-attachment', 'nested-secret'],
      cardsUnder: [
        createTestCard({
          gameCardId: 'secret-attachment',
          name: 'Secret Attachment',
          visibility: 'private',
        }),
        createTestCard({
          gameCardId: 'public-base',
          visibility: 'public',
          cardsUnder: [
            createTestCard({
              gameCardId: 'nested-secret',
              name: 'Nested Secret',
              visibility: 'hidden',
            }),
          ],
        }),
      ],
    },
  };
}

function scenario() {
  const G = createTestGameState();
  const context = departureContext();
  G.activeResolution = { playerId: '0', context: structuredClone(context) };
  G.activeResolution.validTargets = ['secret-attachment', 'nested-secret'];
  G.activeResolution.selectedTargets = ['secret-attachment'];
  G.playerField.sidelined = [
    createTestCard({
      gameCardId: 'departed-host',
      cardsUnder: structuredClone(context.triggeringCardPreviousState!.cardsUnder)?.map(embeddedTestCard),
    }),
  ];
  const queued = {
    ability: createTestAbility({
      actions: [
        {
          type: 'moveToZone',
          sourceZone: 'under',
          target: 'choice',
          destinationZone: 'hand',
          validTargets: ['secret-attachment'],
          chosenTargets: ['secret-attachment'],
        },
      ],
    }),
    sourceCardId: 'departed-host',
    playerId: '0',
    context,
  };
  G.pendingAbilities = [structuredClone(queued)];
  G.triggerBuffer = [structuredClone(queued)];
  return G;
}

describe('private departure provenance player view', () => {
  it.each(['1', null])(
    'redacts active, queued and buffered private provenance for viewer %s',
    (playerID) => {
      const G = scenario();
      const before = structuredClone(G);
      const view = testGame.playerView!({ G, ctx: createTestCtx(), playerID });
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain('secret-attachment');
      expect(serialized).not.toContain('nested-secret');
      expect(serialized).not.toContain('Secret Attachment');
      expect(serialized).not.toContain('Nested Secret');
      expect(view.activeResolution?.context?.triggeringCardPreviousState?.cardsUnder).toEqual([
        expect.objectContaining({ gameCardId: 'public-base', cardsUnder: [] }),
      ]);
      expect(serialized).toContain('public-base-ability');
      expect(G).toEqual(before);
    },
  );

  it('preserves the owner view and authoritative snapshot', () => {
    const G = scenario();
    const before = structuredClone(G);
    const view = testGame.playerView!({ G, ctx: createTestCtx(), playerID: '0' });
    expect(view.activeResolution).toEqual(before.activeResolution);
    expect(view.playerField.sidelined).toEqual(before.playerField.sidelined);
    expect(view.pendingAbilities).toEqual(before.pendingAbilities);
    expect(view.triggerBuffer).toEqual(before.triggerBuffer);
    expect(
      view.pendingAbilities[0].context?.triggeringCardPreviousState?.privateUnderCardIds,
    ).toHaveLength(2);
    expect(G).toEqual(before);
  });

  it('redacts private provenance in the buffer suspended by a play group', () => {
    const G = scenario();
    G.suspendedTriggerBuffer = { triggers: G.triggerBuffer, playerId: '0' };
    G.activeResolution = undefined;
    G.pendingAbilities = [];
    G.triggerBuffer = [];

    const view = testGame.playerView!({ G, ctx: createTestCtx(), playerID: '1' });
    const serialized = JSON.stringify(view.suspendedTriggerBuffer);
    expect(serialized).toContain('public-base');
    for (const secret of [
      'secret-attachment',
      'nested-secret',
      'Secret Attachment',
      'Nested Secret',
    ])
      expect(serialized).not.toContain(secret);
    expect(
      G.suspendedTriggerBuffer.triggers[0].context?.triggeringCardPreviousState
        ?.privateUnderCardIds,
    ).toContain('secret-attachment');
  });

  it('uses the departed card owner when another player owns the queued observer', () => {
    const G = scenario();
    G.activeResolution = undefined;
    G.triggerBuffer = [];
    G.pendingAbilities[0].playerId = '1';
    const view = testGame.playerView!({ G, ctx: createTestCtx(), playerID: '1' });
    expect(JSON.stringify(view)).not.toContain('secret-attachment');
  });

  it('composes with existing private BP-reference redaction', () => {
    const G = scenario();
    G.activeResolution!.savedBpReferences = {
      privateReference: {
        cardId: 'secret-bp-reference',
        ownerId: '0',
        originalZone: 'hand',
        unmodifiedBp: 1000,
        resolvedBp: 1000,
        decidedModifierIds: [],
        complete: true,
      },
    };
    const view = testGame.playerView!({ G, ctx: createTestCtx(), playerID: '1' });
    expect(view.activeResolution?.savedBpReferences).toBeUndefined();
    expect(JSON.stringify(view)).not.toContain('secret-attachment');
    expect(G.activeResolution?.savedBpReferences).toBeDefined();
  });

  it('keeps public observer choices while hiding private IDs in shared contexts', () => {
    const G = scenario();
    const context = G.pendingAbilities[0].context!;
    G.activeResolution = {
      playerId: '1',
      context,
      validTargets: ['public-target', 'secret-attachment'],
    };
    G.pendingAbilities.push({
      sourceCardId: 'observer',
      playerId: '1',
      context,
      ability: createTestAbility({
        actions: [
          {
            type: 'chooseTarget',
            target: 'choice',
            validTargets: ['public-target', 'secret-attachment'],
          },
        ],
      }),
    });
    const view = testGame.playerView!({ G, ctx: createTestCtx(), playerID: '1' });
    expect(view.activeResolution?.validTargets).toEqual(['public-target']);
    expect(JSON.stringify(view)).not.toContain('secret-attachment');
    expect(JSON.stringify(view.pendingAbilities[1].ability)).toContain('public-target');
  });
});

import { describe, expect, it } from 'vitest';
import type { CardAbility } from '@core-types';
import { createGame } from './createGame';
import {
  createTestCard,
  createTestEvents,
  createTestGameState,
  createTestCtx,
} from './test/factories';
import { resolvePendingAbilityQueue } from './effectResolver';
import { handleResolutionResult } from './stages/ability.utils';
import { pickChoiceMoves } from './stages/ability';
import { orchestration } from './moves/deckOrdering';

describe('private deck modal player views', () => {
  it.each(['0', '1'])(
    'masks both decks while seat %s chooses a nested look, orders, and finishes',
    (resolver) => {
      const project = createGame({ playerOne: () => [], playerTwo: () => [] }).playerView!;
      const G = createTestGameState({ playerId: '0', playerTwoId: '1' });
      const ctx = createTestCtx({
        currentPlayer: resolver,
        activePlayers: { [resolver]: 'pickAbilityChoice' },
      });
      const own = resolver === '0' ? G.playerField : G.playerTwoField;
      const other = resolver === '0' ? G.playerTwoField : G.playerField;
      own.deck = [createTestCard({ gameCardId: 'own-secret', visibility: 'hidden' })];
      other.deck = [createTestCard({ gameCardId: 'other-secret', visibility: 'hidden' })];
      const action = {
        type: 'lookAtTopDeck',
        lookId: 'nested-look',
        visibility: 'look',
        count: 1,
        deckOwner: 'self',
        viewer: 'self',
      } as const;
      const ability: CardAbility = {
        id: 'modal-private-deck',
        timing: 'onPlayed' as const,
        description: 'Choose one nested deck action.',
        actions: [],
        choices: [
          { id: 'stop', description: 'Stop', actions: [] },
          {
            id: 'outer',
            description: 'Outer choice',
            actions: [],
            choices: [
              { id: 'skip', description: 'Skip', actions: [] },
              {
                id: 'inner',
                description: 'Look and place',
                actions: [
                  action,
                  {
                    type: 'moveLookedCards',
                    lookId: 'nested-look',
                    destination: 'hand',
                    selectionMin: 0,
                    selectionMax: 1,
                  },
                  {
                    type: 'placeRemainingLookedCards',
                    lookId: 'nested-look',
                    destination: 'bottom',
                  },
                ],
              },
            ],
          },
        ],
      };
      own.frontLine = [createTestCard({ gameCardId: 'source', abilities: [ability] })];
      G.pendingAbilities = [{ ability, sourceCardId: 'source', playerId: resolver }];
      G.stage = 'pickAbilityChoice';
      const events = createTestEvents();
      function checkViews(open: boolean) {
        for (const playerID of ['0', '1', null]) {
          const snapshot = project({ G, ctx, playerID });
          const data = JSON.stringify(snapshot);
          expect(data).not.toContain('other-secret');
          if (open && playerID === resolver) {
            expect(
              snapshot.activeResolution?.deckWindows?.['nested-look'].cards[0].gameCardId,
            ).toBe('own-secret');
          } else expect(data).not.toContain('own-secret');
        }
      }
      checkViews(false);
      handleResolutionResult({ G, ctx, events, result: resolvePendingAbilityQueue(G, resolver) });
      for (const choice of ['outer', 'inner']) {
        expect(G.activeResolution?.choices?.some((c) => c.id === choice)).toBe(true);
        checkViews(false);
        expect(
          pickChoiceMoves.pickChoice(
            { G, ctx, events },
            choice,
            G.activeResolution?.resolutionDecision,
          ),
        ).toBeUndefined();
      }
      expect(G.stage).toBe('orderDeckCards');
      checkViews(true);
      const result = orchestration.orderCards(G, resolver, {
        selectedIds: [],
        order: ['own-secret'],
        position: 'bottom',
      });
      if (typeof result === 'string') throw new Error(result);
      handleResolutionResult({
        G,
        ctx,
        events,
        result: resolvePendingAbilityQueue(G, resolver, result.selectionCount),
      });
      expect(G.stage).not.toBe('orderDeckCards');
      expect(own.deck[0].gameCardId).toBe('own-secret');
      checkViews(false);
    },
  );
});

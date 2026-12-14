import { describe, expect, it } from 'vitest';
import type { EffectAction, PlayLookedCardsAction } from '@core-types';
import { createTestAbility, createTestCard, createTestGameState } from '../../test/factories';
import { lookAtTopDeckHandler } from '../../actions/lookAtTopDeck';
import { playLookedCardsHandler } from '../../actions/playLookedCards';
import { handleMoveLookedCardsStep } from '../../moves/deckOrdering/selection';
import { resolveLookedCardPlayStep } from '../../moves/deckOrdering/router';
import { placeRemainingLookedCardsStep } from './placement';
import { canUseHeldLookedCard } from './canUseHeldLookedCard';

function blockedLifeWindow(
  action: EffectAction,
  destinationZone: 'sidelined' | 'energyLine' = 'sidelined',
) {
  const G = createTestGameState();
  G.playerField.life = ['A', 'B', 'C'].map((gameCardId) =>
    createTestCard({ gameCardId, visibility: 'hidden' }),
  );
  G.fieldEffects.push({
    type: 'movementRestriction',
    sourceZone: 'life',
    destinationZone,
    targetPlayer: 'self',
    sourceCardId: 'lock',
    playerId: '0',
    scope: 'ownAbility',
    duration: 'turn',
  });
  G.activeResolution = {
    playerId: '0',
    sourceCardId: 'source',
    actionIndex: 0,
    ability: createTestAbility({ actions: [action, { type: 'draw', count: 1 }] }),
  };
  lookAtTopDeckHandler(
    G,
    {
      type: 'lookAtTopDeck',
      lookId: 'life',
      sourceZone: 'life',
      visibility: 'look',
      count: 2,
    },
    'source',
    '0',
  );
  return { G, active: G.activeResolution };
}

function expectUnchangedLife(G: ReturnType<typeof createTestGameState>) {
  expect(G.playerField.life.map((card) => card.gameCardId)).toEqual(['A', 'B', 'C']);
  expect(G.playerField.life.every((card) => card.visibility === 'hidden')).toBe(true);
  expect(G.playerField.sidelined).toEqual([]);
  expect(G.turnHistory.events.filter((event) => event.type === 'movedToZone')).toEqual([]);
}

describe('blocked life-window rollback', () => {
  it.each([{ order: ['C', 'B'] }, { order: ['B', 'C'] }])(
    'preserves original life order for rejected remainder order %j',
    ({ order }) => {
      const action = {
        type: 'placeRemainingLookedCards',
        lookId: 'life',
        destination: 'sidelined',
        orderMode: 'chooseOrder',
        saveResultAs: 'moved',
      } as const;
      const { G, active } = blockedLifeWindow(action);
      expect(placeRemainingLookedCardsStep(G, '0', active, action, order)).toEqual({
        selectionCount: 0,
      });
      expectUnchangedLife(G);
      expect(active.savedActionResults?.moved).toEqual([]);
    },
  );

  it.each([{ ids: ['C', 'B'] }, { ids: ['B', 'C'] }])(
    'preserves original life order for rejected selection %j',
    ({ ids }) => {
      const action = {
        type: 'moveLookedCards',
        lookId: 'life',
        destination: 'energyLine',
        selectionMin: 0,
        selectionMax: 2,
      } as const;
      const { G, active } = blockedLifeWindow(action, 'energyLine');
      expect(handleMoveLookedCardsStep(G, '0', active, action, ids, ids)).toEqual({
        selectionCount: 0,
      });
      expectUnchangedLife(G);
      expect(active.deckWindows?.life.selectedCardIds).toEqual([]);
    },
  );

  it('merges separate rejected selections back into their original life positions', () => {
    const action = {
      type: 'moveLookedCards',
      lookId: 'life',
      destination: 'energyLine',
      selectionMin: 0,
      selectionMax: 1,
    } as const;
    const { G, active } = blockedLifeWindow(action, 'energyLine');
    for (const id of ['C', 'B']) {
      expect(handleMoveLookedCardsStep(G, '0', active, action, [id], [])).toEqual({
        selectionCount: 0,
      });
    }
    expectUnchangedLife(G);
  });
});

describe('held-card energy override', () => {
  it.each([false, true])(
    'honors ignoreEnergy=%s in eligibility and disposition',
    (ignoreEnergy) => {
      const card = createTestCard({
        gameCardId: 'held',
        type: 'event',
        requiredEnergy: 4,
        apCost: 1,
      });
      const action: PlayLookedCardsAction = {
        type: 'playLookedCards',
        lookId: 'held-window',
        selectionMin: 0,
        selectionMax: 1,
        holdForDisposition: true,
        restrictions: { ignoreAp: true, ignoreEnergy },
      };
      const G = createTestGameState();
      G.playerField.frontLine = [];
      G.playerField.energyLine = [];
      G.playerField.apAvailable = 0;
      G.playerField.deck = [card];
      G.activeResolution = {
        playerId: '0',
        turnPlayerId: '0',
        sourceCardId: 'source',
        actionIndex: 0,
        ability: createTestAbility({
          actions: [
            action,
            {
              type: 'placeRemainingLookedCards',
              lookId: 'held-window',
              destination: 'bottom',
            },
            { type: 'draw', count: 1 },
          ],
        }),
      };
      lookAtTopDeckHandler(
        G,
        {
          type: 'lookAtTopDeck',
          lookId: 'held-window',
          count: 1,
          visibility: 'look',
        },
        'source',
        '0',
      );
      const active = G.activeResolution;
      expect(playLookedCardsHandler(G, '0', active, action, ['held'])).toEqual({
        selectionCount: 1,
      });
      expect(placeRemainingLookedCardsStep(G, '0', active, active.ability!.actions[1], [])).toEqual(
        { selectionCount: 1 },
      );
      expect(canUseHeldLookedCard(G, card, '0', action)).toBe(ignoreEnergy);
      const result = resolveLookedCardPlayStep(G, '0', active, {
        lookId: 'held-window',
        selectedCardId: 'held',
        disposition: 'play',
      });
      if (ignoreEnergy) {
        expect(result).toEqual({ selectionCount: 1, stage: 'resolveAbilities' });
        expect(G.pendingPlayCard).toMatchObject({
          cardId: 'held',
          fromZone: 'resolution',
          ignoreEnergy: true,
          ignoreAp: true,
          zoneChangeCause: {
            category: 'ability',
            sourceCardId: 'source',
            sourcePlayerId: '0',
            sourceAbilityId: active.ability!.id,
          },
        });
      } else {
        expect(result).toBe('INVALID_MOVE');
        expect(G.pendingPlayCard).toBeUndefined();
      }
    },
  );
});

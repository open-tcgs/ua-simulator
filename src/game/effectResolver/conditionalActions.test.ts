import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import { CardAbility, EffectAction, Stage } from '@core-types';
import { createTestCard } from '../test/factories';
import { describe, it, expect, vi } from 'vitest';
import {
  createTestCtx,
  createTestEvents,
  createTestRandom,
  createTestGameState,
} from '../test/factories';
import { triggerAbilities, executeActions } from '../effectResolver';
import { handleResolutionResult } from '../stages/ability.utils';
import { resolvePendingAbilityQueue } from '../effectResolver';
import { orderDeckCardsStage } from '../stages/deckOrdering';

function setupTest() {
  const G = createTestGameState();
  const ctx = createTestCtx({
    currentPlayer: '0',
    playOrder: ['0', '1'],
    phase: 'play',
  });

  const events = createTestEvents();
  const originalSetStage = events.setStage;
  events.setStage = vi.fn((stage: string) => {
    G.stage = stage as Stage;
    originalSetStage(stage);
  });

  return {
    G,
    ctx,
    events,
    playerID: '0',
    log: { setMetadata: vi.fn() },
    random: createTestRandom(),
  };
}

describe('Conditional Actions', () => {
  it('Should SKIP sideline if Ruroni Kenshin is NOT found', () => {
    const { G, ctx, events, playerID, log, random } = setupTest();

    // No Kenshin in top 2
    const c1 = { ...createTestCard({ color: 'purple' }), gameCardId: 'c1', name: 'Other' };
    const c2 = { ...createTestCard({ color: 'purple' }), gameCardId: 'c2', name: 'Other' };
    const handCard = { ...createTestCard({ color: 'purple' }), gameCardId: 'hand1' };

    G.playerField.deck = [c2, c1];
    G.playerField.hand = [handCard];

    const ability: CardAbility = {
      id: 'conditional-kenshin-fail',
      timing: 'onPlayed',
      description: 'Look at top 2, pick 1 Ruroni Kenshin. If you do, sideline 1 from hand.',
      actions: [
        {
          type: 'lookAtTopDeck',
          lookId: 'conditional-kenshin-fail-look',
          count: 2,
          visibility: 'look',
        },
        {
          type: 'moveLookedCards',
          lookId: 'conditional-kenshin-fail-look',
          destination: 'hand',
          selectionMin: 0,
          selectionMax: 1,
          restrictions: { name: 'Ruroni Kenshin' },
        },
        {
          type: 'placeRemainingLookedCards',
          lookId: 'conditional-kenshin-fail-look',
          destination: 'top',
          orderMode: 'chooseOrder',
        },
        {
          type: 'sideline',
          target: 'choice',
          executeIfCount: { operator: '==', value: 1 },
        },
      ],
    };

    const sourceCard = {
      ...createTestCard({ color: 'purple' }),
      gameCardId: 'source',
      abilities: [ability],
    };
    G.playerField.frontLine = [sourceCard];

    triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'source' });
    const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
    handleResolutionResult({ G, events, ctx, result: res });
    expect(G.stage).toBe('orderDeckCards');

    // Order cards -> should finish ability since sideline execution count will be 0
    const orderCards = orderDeckCardsStage.moves!.orderCards;
    const moveFn = typeof orderCards === 'function' ? orderCards : orderCards.move;
    moveFn(
      { G, ctx, events, playerID, log, random },
      {
        selectedIds: [],
        order: ['c1', 'c2'],
        position: 'top',
      },
    );

    expect(G.pendingAbilities.length).toBe(0);
    expect(G.playerField.hand).toContain(handCard); // hand1 NOT sidelined
  });

  it('Atomic Conditional: Draw 1, if you did, gain 1000 BP', () => {
    const { G } = setupTest();
    const card = { ...createTestCard({ color: 'purple' }), gameCardId: 'card' };
    G.playerField.frontLine = [card];
    G.playerField.deck = [{ ...createTestCard({ color: 'purple' }), gameCardId: 'top' }];

    const actions: EffectAction[] = [
      { type: 'draw', count: 1 },
      {
        type: 'modifyBP',
        target: 'self',
        amount: 1000,
        executeIfCount: { operator: '==', value: 1 },
      },
    ];

    executeActions(G, actions, 'card', '0', 0);
    expect(resolvedBpDelta(G, card)).toBe(1000);

    // Reset and test fail
    G.playerField.deck = [];
    executeActions(G, actions, 'card', '0', 0);
    expect(resolvedBpDelta(G, card)).toBe(1000);
  });

  describe('Action-Level Conditions (action.condition)', () => {
    it('Should execute action only if its condition is met', () => {
      const { G } = setupTest();
      const card = { ...createTestCard({ color: 'purple' }), gameCardId: 'card' };
      G.playerField.frontLine = [card];
      G.playerField.removal = [];

      const actions: EffectAction[] = [
        {
          type: 'modifyBP',
          target: 'self',
          amount: 1000,
          conditions: [
            {
              type: 'removalCount',
              operator: '>=',
              value: 1,
            },
          ],
        },
      ];

      // Condition NOT met (0 cards in removal)
      executeActions(G, actions, 'card', '0', 0);
      expect(resolvedBpDelta(G, card)).toBe(0);

      // Condition MET (1 card in removal)
      G.playerField.removal.push({ ...createTestCard({ color: 'purple' }), gameCardId: 'r1' });
      executeActions(G, actions, 'card', '0', 0);
      expect(resolvedBpDelta(G, card)).toBe(1000);
    });

    it('Should skip interactive action if its condition is NOT met', () => {
      const { G, ctx, events } = setupTest();
      G.playerField.frontLine = [{ ...createTestCard({ color: 'purple' }), gameCardId: 'source' }];
      G.playerField.removal = [];
      G.playerField.hand = [{ ...createTestCard({ color: 'purple' }), gameCardId: 'h1' }];

      const ability: CardAbility = {
        id: 'conditional-action',
        timing: 'onPlayed',
        actions: [
          {
            type: 'sideline',
            target: 'choice',
            restrictions: { zones: ['hand'] },
            conditions: [
              {
                type: 'removalCount',
                operator: '>=',
                value: 1,
              },
            ],
          },
        ],
      };

      const createPending = () => ({
        ability: JSON.parse(JSON.stringify(ability)),
        sourceCardId: 'source',
        playerId: '0',
        costPaid: true,
      });

      // Condition NOT met
      G.pendingAbilities = [createPending()];
      const res1 = resolvePendingAbilityQueue(G, ctx.currentPlayer);
      handleResolutionResult({ G, events, ctx, result: res1 });
      expect(G.stage).not.toBe('pickAbilityTarget');
      expect(G.pendingAbilities.length).toBe(0);

      // Condition MET
      G.playerField.removal.push({ ...createTestCard({ color: 'purple' }), gameCardId: 'r1' });
      G.pendingAbilities = [createPending()];
      const res2 = resolvePendingAbilityQueue(G, ctx.currentPlayer);
      handleResolutionResult({ G, events, ctx, result: res2 });
      expect(G.stage).toBe('pickAbilityTarget');
    });
  });
});

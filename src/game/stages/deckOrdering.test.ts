import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createTestAbility,
  createTestCard,
  createTestCtx,
  createTestEvents,
  createTestGameState,
} from '../test/factories';
import { orderDeckCardsStage } from './deckOrdering';
import { orchestration } from '../moves/deckOrdering';
import * as effectResolver from '../effectResolver';
import type {
  ActiveResolution,
  ChooseLookedCardsDestinationAction,
  EffectAction,
  PlayLookedCardsAction,
} from '@core-types';
import type { ResolutionDecisionToken } from '../../types/gameState/resolution/resolutionDecision';

type DeckOrderingMove = (
  context: {
    G: ReturnType<typeof createTestGameState>;
    ctx: ReturnType<typeof createTestCtx>;
    events: ReturnType<typeof createTestEvents>;
    playerID?: string;
  },
  args: {
    selectedIds?: string[];
    order: string[];
    position: 'top' | 'bottom';
    destinationChoice?: string;
    lookId?: string;
    selectedCardId?: string;
    placement?: 'frontLine' | 'energyLine';
    remainderOrder?: string[];
  },
  expectedDecision?: ResolutionDecisionToken,
) => unknown;

function getLookedCardPlayMove(): DeckOrderingMove {
  const config = orderDeckCardsStage.moves!.resolveLookedCardPlay;
  if (typeof config === 'function') throw new Error('Expected a redacted move');
  return config.move as unknown as DeckOrderingMove;
}

function createOpponentOwnedResolution(
  action: EffectAction,
): ReturnType<typeof createTestGameState> {
  const active: ActiveResolution = {
    playerId: '0',
    sourceCardId: 'source-card',
    actionIndex: 0,
    ability: createTestAbility({ actions: [action] }),
    deckWindows: {
      'opponent-window': {
        lookId: 'opponent-window',
        deckOwnerId: '1',
        visibility: 'reveal',
        sourceZone: 'deck',
        cards: [createTestCard({ gameCardId: 'opponent-top' })],
        exposedCardIds: ['opponent-top'],
        selectedCards: [],
        selectedCardIds: [],
        selectedCount: 0,
        remainingCardIds: ['opponent-top'],
        orderedBucketResults: [],
      },
    },
  };
  return createTestGameState({ activeResolution: active });
}

describe('orderDeckCards stage ownership', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects a resolving-controller destination submission without mutating the opponent window', () => {
    const action: ChooseLookedCardsDestinationAction = {
      type: 'chooseLookedCardsDestination',
      lookId: 'opponent-window',
      choices: ['top', 'sidelined'],
      decisionOwner: 'deckOwner',
    };
    const G = createOpponentOwnedResolution(action);
    const before = structuredClone(G);
    const orderConfig = orderDeckCardsStage.moves!.orderCards;
    const orderCards = (typeof orderConfig === 'function'
      ? orderConfig
      : orderConfig.move) as unknown as DeckOrderingMove;
    const orderSpy = vi.spyOn(orchestration, 'orderCards');

    expect(
      orderCards(
        {
          G,
          ctx: createTestCtx({ currentPlayer: '0' }),
          events: createTestEvents(),
          playerID: '0',
        },
        {
          selectedIds: [],
          order: ['opponent-top'],
          position: 'top',
          destinationChoice: 'sidelined',
        },
      ),
    ).toBe('INVALID_MOVE');

    expect(orderSpy).not.toHaveBeenCalled();
    expect(G).toEqual(before);
  });

  it('authorizes the opponent while continuing the queue as the resolver', () => {
    const action: ChooseLookedCardsDestinationAction = {
      type: 'chooseLookedCardsDestination',
      lookId: 'opponent-window',
      choices: ['top', 'sidelined'],
      decisionOwner: 'deckOwner',
    };
    const G = createOpponentOwnedResolution(action);
    const ctx = createTestCtx({ currentPlayer: '0' });
    const events = createTestEvents();
    const orderConfig = orderDeckCardsStage.moves!.orderCards;
    const orderCards = (typeof orderConfig === 'function'
      ? orderConfig
      : orderConfig.move) as unknown as DeckOrderingMove;
    const orderSpy = vi.spyOn(orchestration, 'orderCards').mockReturnValue({ selectionCount: 1 });
    const queueSpy = vi.spyOn(effectResolver, 'resolvePendingAbilityQueue').mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });

    orderCards(
      { G, ctx, events, playerID: '1' },
      {
        selectedIds: [],
        order: ['opponent-top'],
        position: 'top',
        destinationChoice: 'top',
      },
    );

    expect(orderSpy).toHaveBeenCalledWith(G, '0', expect.any(Object));
    expect(queueSpy).toHaveBeenCalledWith(G, '0', 1);
  });

  it('rejects a non-owner resolveLookedCardPlay submission before orchestration', () => {
    const action: PlayLookedCardsAction = {
      type: 'playLookedCards',
      lookId: 'opponent-window',
      selectionMin: 0,
      selectionMax: 1,
      decisionOwner: 'deckOwner',
    };
    const G = createOpponentOwnedResolution(action);
    const before = structuredClone(G);
    const resolveLookedCardPlay = getLookedCardPlayMove();
    const playSpy = vi.spyOn(orchestration, 'resolveLookedCardPlay');

    expect(
      resolveLookedCardPlay(
        {
          G,
          ctx: createTestCtx({ currentPlayer: '0' }),
          events: createTestEvents(),
          playerID: '0',
        },
        {
          lookId: 'opponent-window',
          selectedCardId: 'opponent-top',
          placement: 'frontLine',
          order: [],
          position: 'top',
        },
      ),
    ).toBe('INVALID_MOVE');

    expect(playSpy).not.toHaveBeenCalled();
    expect(G).toEqual(before);
  });

  it('rejects a stale inline reveal decision even when its lookId and card still match', () => {
    const G = createOpponentOwnedResolution({
      type: 'playLookedCards',
      lookId: 'opponent-window',
      selectionMin: 0,
      selectionMax: 1,
    });
    G.activeResolution!.resolutionDecision = { decisionId: 'reveal-decision', revision: 3 };
    const before = structuredClone(G);
    const move = getLookedCardPlayMove();
    const playSpy = vi.spyOn(orchestration, 'resolveLookedCardPlay');
    expect(
      move(
        { G, ctx: createTestCtx(), events: createTestEvents(), playerID: '0' },
        {
          lookId: 'opponent-window',
          selectedCardId: 'opponent-top',
          placement: 'frontLine',
          order: [],
          position: 'top',
        },
        { decisionId: 'reveal-decision', revision: 2 },
      ),
    ).toBe('INVALID_MOVE');
    expect(playSpy).not.toHaveBeenCalled();
    expect(G).toEqual(before);
  });
});

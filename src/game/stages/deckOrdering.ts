import { StageConfig } from 'boardgame.io';
import { GameState, INVALID_MOVE } from '@core-types';
import { handleResolutionResult, type StageMoveContext } from './ability.utils';
import { resolvePendingAbilityQueue } from '../effectResolver';
import { orchestration } from '../moves/deckOrdering';
import type { ResolveLookedCardPlayArgs } from '../moves/deckOrdering/types';
import { getResolverPlayerId } from './resolverOwner';
import { getDeckWindowDecisionOwnerId } from '../effectResolver/deckWindow/ownership';
import {
  matchesActiveResolutionDecisionToken,
  type ResolutionDecisionToken,
} from '../../types/gameState/resolution/resolutionDecision';

function hasStaleLookedCardDecision(G: GameState, expectedDecision?: ResolutionDecisionToken) {
  return (
    !!expectedDecision &&
    !matchesActiveResolutionDecisionToken(G.activeResolution, G.stage ?? '', expectedDecision)
  );
}

export const orderDeckCardsStage: StageConfig<GameState> = {
  moves: {
    orderCards: {
      redact: true,
      move: (
        context: StageMoveContext & { playerID?: string },
        args: {
          selectedIds: string[];
          order: string[];
          position: 'top' | 'bottom';
          destinationChoice?: string;
        },
      ) => {
        const { G, ctx, playerID } = context;
        const resolverPlayerId = getResolverPlayerId(G, ctx);
        const submittingPlayerId = playerID ?? resolverPlayerId;
        if (submittingPlayerId !== getDeckWindowDecisionOwnerId(G, resolverPlayerId)) {
          return INVALID_MOVE;
        }
        const result = orchestration.orderCards(G, resolverPlayerId, args);

        if (result === INVALID_MOVE) return INVALID_MOVE;

        if ('stage' in result && result.stage === 'pickRaidTarget') {
          handleResolutionResult({
            ...context,
            result: {
              status: 'WAITING_FOR_INPUT',
              stage: 'pickRaidTarget',
              playerId: G.pendingPlayCard?.playerId ?? resolverPlayerId,
            },
          });
          return;
        }

        // Continue with the count produced by this deck-selection step so follow-up
        // executeIfCount branches see the cards that were actually chosen.
        const res = resolvePendingAbilityQueue(G, resolverPlayerId, result.selectionCount);
        handleResolutionResult({ ...context, result: res });
      },
    },
    resolveLookedCardPlay: {
      redact: true,
      move: (
        context: StageMoveContext & { playerID?: string },
        args: ResolveLookedCardPlayArgs,
        expectedDecision?: ResolutionDecisionToken,
      ) => {
        const { G, ctx, playerID } = context;
        if (hasStaleLookedCardDecision(G, expectedDecision)) {
          return INVALID_MOVE;
        }
        const resolverPlayerId = getResolverPlayerId(G, ctx);
        const submittingPlayerId = playerID ?? resolverPlayerId;
        if (submittingPlayerId !== getDeckWindowDecisionOwnerId(G, resolverPlayerId)) {
          return INVALID_MOVE;
        }
        const result = orchestration.resolveLookedCardPlay(G, resolverPlayerId, args);

        if (result === INVALID_MOVE) return INVALID_MOVE;

        if ('stage' in result && result.stage === 'pickRaidTarget') {
          handleResolutionResult({
            ...context,
            result: {
              status: 'WAITING_FOR_INPUT',
              stage: 'pickRaidTarget',
              playerId: G.pendingPlayCard?.playerId ?? resolverPlayerId,
            },
          });
          return;
        }

        const res = resolvePendingAbilityQueue(G, resolverPlayerId, result.selectionCount);
        handleResolutionResult({ ...context, result: res });
      },
    },
  },
};

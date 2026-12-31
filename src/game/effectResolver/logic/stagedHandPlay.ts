import type { GameState } from '@core-types';
import type { PendingPlayCard } from '../../../types/gameState/resolution/pendingPlayCard';
import { queueNextPendingSavedResultPlay } from '../../actions/saveActionResult';
import { playCardLogic } from '../mutators/playCardLogic';
import { findCardContainer } from '../queries/findCardContainer';
import type { ResolutionResult } from '../types';
import { completePendingPlacement, recordPendingPlacement } from './pendingPlacement';
import { resolvePendingAbilityQueue } from './pendingAbility/resolvePendingAbilityQueue';

type Line = 'frontLine' | 'energyLine';

/** Collect line choices for one free, non-Raid hand play into empty slots. */
export function placeStagedHandPlay(
  G: GameState,
  pending: PendingPlayCard,
  line: Line,
): ResolutionResult | undefined {
  if (!pending.stagedHandPlays && !canStageHandPlay(G, pending)) return;

  const { cardId, playerId } = pending;
  const placements = [...(pending.stagedHandPlays ?? []), { cardId, line }];
  if (queueNextPendingSavedResultPlay(G, { ...pending, stagedHandPlays: placements })) {
    return { status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities', playerId };
  }

  let count = 0;
  for (const placement of placements) {
    const entry = { ...pending, cardId: placement.cardId };
    G.pendingPlayCard = entry;
    const eventCount = G.turnHistory.events.length;
    playCardLogic(G, playerId, entry.cardId, placement.line, 'hand', {
      restForDuration: entry.resting ? 1 : 0,
      triggerOnPlayed: entry.triggerOnPlayed,
      zoneChangeCause: entry.zoneChangeCause,
      playMode: 'effect',
    });
    count += recordPendingPlacement(G, entry, placement.line, eventCount);
  }
  G.pendingPlayCard = pending;
  return (
    completePendingPlacement(G, pending, 'placed', count) ?? resolvePendingAbilityQueue(G, playerId)
  );
}

function canStageHandPlay(G: GameState, pending: PendingPlayCard): boolean {
  const { cardId, remainingCardIds, playerId } = pending;
  return (
    !!pending.emptySlotsOnly &&
    !!pending.onPlayedBatch &&
    !!remainingCardIds?.length &&
    !pending.autoPlacement &&
    !pending.paySelectedCardCost &&
    !pending.savedResultKey &&
    !pending.destinationZoneAfterPlay &&
    [cardId, ...remainingCardIds].every((id) => {
      const source = findCardContainer(G, id);
      return source?.zone === 'hand' && source.playerId === playerId;
    })
  );
}

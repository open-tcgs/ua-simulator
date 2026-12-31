import { optionalCardDefinition, resolveCardDefinition } from '../../../selectors/cardDefinitionResolver';
import { GameState } from '@core-types';
import { ResolutionResult } from '../../types';
import { getPlayerField, findCardContainer } from '../../queries';
import { flushDeferredStackSplits } from '../../mutators/flushDeferredStackSplits';
import { transferAfterResolution } from '../../../movement/movement';
import { updateEnergyAvailable } from '../../mutators/updateEnergyAvailable';
import { markCompletionTriggerGroups } from '../playTriggerOrdering';

/**
 * Resets the active resolution state and moves event cards to sidelined.
 */
export function cleanupComplete(G: GameState, playerId: string): ResolutionResult {
  flushDeferredStackSplits(G);
  G.activeResolution = undefined;

  const players = [G.playerId, G.playerTwoId].filter((pid): pid is string => !!pid);
  players.forEach((pid) => {
    const field = getPlayerField(G, pid);
    [...field.frontLine, ...field.energyLine].forEach((c) => {
      if (optionalCardDefinition(c)?.type === 'event') {
        transferAfterResolution(G, { cardId: c.gameCardId, destinationZone: 'sidelined' });
      }
    });
    updateEnergyAvailable(G, field, pid);
  });
  return { status: 'COMPLETE', playerId };
}

/**
 * Removes the current pending ability and resets the active resolution.
 * If the source card is in a temporary zone, it moves it to the default destination.
 */
export function finishCurrentAndTryNext(G: GameState, _playerId: string): void {
  flushDeferredStackSplits(G);
  const pending = G.pendingAbilities.shift();
  if (pending && G.activeResolution?.nestedCount) {
    markCompletionTriggerGroups(
      G.pendingAbilities,
      pending,
      G.activeResolution.nestedCount,
      G.activeResolution.turnPlayerId,
    );
  }
  if (pending && pending.defaultDestinationZone) {
    const source = findCardContainer(G, pending.sourceCardId);
    const temporaryZones = ['life', 'deck', 'revealed', 'resolution'];
    if (
      source &&
      temporaryZones.includes(source.zone) &&
      !hasExplicitEventDestination(pending, source)
    ) {
      transferAfterResolution(G, {
        cardId: pending.sourceCardId,
        destinationZone: pending.defaultDestinationZone,
        cause: pending.defaultDestinationCause,
      });
    }
  }
  G.activeResolution = undefined;
}

function hasExplicitEventDestination(
  pending: GameState['pendingAbilities'][number],
  source: NonNullable<ReturnType<typeof findCardContainer>>,
): boolean {
  if (pending.ability.timing !== 'onPlayed' || source.zone === 'resolution') return false;
  return source.container.some(
    (card) => card.gameCardId === pending.sourceCardId && resolveCardDefinition(card).type === 'event',
  );
}

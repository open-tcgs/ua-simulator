import type { PendingMoveReplacement } from '../../types/gameState/resolution/pendingMoveReplacement';
import type { GameState } from '@core-types';
import { moveCard } from '../effectResolver/mutators/moveCard';
import { isZeroBpFieldCharacter } from '../effectResolver/queries/fieldBp';
import type { ResolutionResult, ResolverContext } from '../effectResolver/types';

type BpContinuation = NonNullable<PendingMoveReplacement['continuation']>;
type BpRetirementContinuation = BpContinuation & {
  bpRetirement: NonNullable<BpContinuation['bpRetirement']>;
};

export function continueBpRetirement(
  G: GameState,
  continuation: BpRetirementContinuation,
  runningCount: number,
  ctx?: ResolverContext,
): ResolutionResult | number {
  const state = continuation.bpRetirement;
  const { candidateIds, countedTargetIds, turnPlayerId } = state;
  const remaining = [...candidateIds];
  const context = ctx ?? {
    triggerContext: {
      ...G.activeResolution?.context,
      playerId: continuation.playerId,
      turnPlayerId,
    },
  };
  let count = runningCount;
  // Moving a character can take an aura off the field, so restart the live check after each move.
  let index = remaining.findIndex((id) => isZeroBpFieldCharacter(G, id, turnPlayerId));
  while (index >= 0) {
    const [cardId] = remaining.splice(index, 1);
    const result = moveCard(G, cardId, 'sidelined', continuation.sourceCardId, context, {
      category: 'rule',
      kind: 'bpReductionToZero',
      sourceCardId: continuation.sourceCardId,
    });
    if (result) {
      const pending = G.activeResolution?.pendingMoveReplacement;
      if (pending) {
        pending.continuation = {
          ...continuation,
          runningCount: count,
          bpRetirement: { ...state, candidateIds: remaining },
        };
      }
      return result;
    }
    if (countedTargetIds.includes(cardId)) count++;
    index = remaining.findIndex((id) => isZeroBpFieldCharacter(G, id, turnPlayerId));
  }
  return continuation.resultCount ?? count;
}

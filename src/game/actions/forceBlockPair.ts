import type { ForceBlockPairAction } from '../../types/actions/forceBlockPair';
import type { GameState } from '../../types/gameState/state';

export const forceBlockPairHandler = (
  G: GameState,
  action: ForceBlockPairAction,
  sourceCardId: string,
  playerId: string,
): number => {
  const [blockerCardId, selectedAttackerId] = action.chosenTargets ?? [];
  const attackerCardId = action.attacker === 'source' ? sourceCardId : selectedAttackerId;
  if (!blockerCardId || !attackerCardId) return 0;

  G.fieldEffects.push({
    type: 'forceBlockPair',
    blockerCardId,
    attackerCardId,
    sourceCardId,
    playerId,
    duration:
      action.duration === 'permanent' || action.duration === 'untilStartOfNextTurn'
        ? action.duration
        : 'turn',
  });

  return 1;
};

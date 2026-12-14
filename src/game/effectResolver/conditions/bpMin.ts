import { GameState } from '@core-types';
import { ConditionBranch, ConditionHandler } from './types';
import { compare } from '../compare';
import { findCardById } from '../queries/findCardById';
import { getPower } from '../queries/getPower';

/**
 * Checks the source card's BP against the specified value.
 */
export const bpMinHandler: ConditionHandler<ConditionBranch<'bpMin'>> = (
  G: GameState,
  condition,
  sourceCardId: string,
  _playerId: string,
  context,
) => {
  if (condition.savedBpReferenceKey !== undefined) {
    const referencedBP = getSavedBpReference(G, condition.savedBpReferenceKey);
    if (referencedBP === undefined) return false;

    return compare(referencedBP, condition.operator ?? '>=', condition.value);
  }

  const card = findCardById(G, sourceCardId);
  if (!card) return false;

  const currentBP = getPower(card, G, undefined, context?.turnPlayerId);
  const requiredBP =
    typeof condition.value === 'number' ? condition.value : Number(condition.value);

  if (isNaN(requiredBP)) return false;

  return compare(currentBP, condition.operator ?? '>=', requiredBP);
};

function getSavedBpReference(G: GameState, resultKey: string): number | undefined {
  return G.activeResolution?.savedBpReferences?.[resultKey]?.resolvedBp;
}

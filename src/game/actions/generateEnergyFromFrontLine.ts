import { GameState, GenerateEnergyFromFrontLineAction } from '@core-types';
import { getSourceCard, getSourceCardId } from './sourceCard';

/**
 * Handler for the 'generateEnergyFromFrontLine' action.
 * Allows a character to contribute to the energy pool even if they are on the front line.
 */
export const generateEnergyFromFrontLineHandler = (
  G: GameState,
  action: GenerateEnergyFromFrontLineAction,
  sourceCardId: string,
  playerId: string,
): number => {
  const sourceCard = getSourceCard(G, sourceCardId);
  if (!sourceCard) return 0;

  const resolvedSourceCardId = getSourceCardId(sourceCard, sourceCardId);

  const duration = action.duration || 'turn';

  const selectedIds = action.chosenTargets;
  if (selectedIds?.length === 0) return 0;

  const targetRestrictions = selectedIds
    ? { cardId: selectedIds }
    : (action.restrictions ?? (action.target === 'all' ? {} : { cardId: [sourceCard.gameCardId] }));

  // For 'generateEnergyFromFrontLine', we use FieldEffects to manage multi-turn durations
  // like 'untilStartOfNextTurn' which aren't supported by card-level properties.
  G.fieldEffects.push({
    type: 'frontLineEnergy',
    targetRestrictions,
    sourceCardId: resolvedSourceCardId,
    playerId,
    duration: duration as 'turn' | 'permanent' | 'untilStartOfNextTurn',
  });

  return selectedIds?.length ?? 1;
};

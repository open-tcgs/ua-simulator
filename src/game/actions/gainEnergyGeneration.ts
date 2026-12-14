import { GainEnergyGenerationAction, GameState } from '@core-types';
import { findCardById, resolveTargetIds } from '../effectResolver/queries';
import { getSourceCard, getSourceCardId } from './sourceCard';
import { getEffectiveActionValue } from '../effectResolver/queries/getEffectiveActionValue';
import type { ResolverContext } from '../effectResolver/types';

export const gainEnergyGenerationHandler = (
  G: GameState,
  action: GainEnergyGenerationAction,
  sourceCardId: string,
  playerId: string,
  _lastCount?: number,
  ctx?: ResolverContext,
): number => {
  const sourceCard = getSourceCard(G, sourceCardId);
  const resolvedSourceCardId = sourceCard
    ? getSourceCardId(sourceCard, sourceCardId)
    : sourceCardId;

  const gain = Number(getEffectiveActionValue(G, action, sourceCardId, playerId) ?? 0);
  const duration =
    action.duration === 'untilStartOfNextTurn' || action.duration === 'turn'
      ? action.duration
      : 'permanent';

  let targetIds = resolveTargetIds(G, action, sourceCardId, playerId);
  if (targetIds.length === 0) {
    targetIds = [sourceCardId];
  }
  let processed = 0;

  targetIds.forEach((id) => {
    const card = findCardById(G, id);
    if (!card) return;

    processed++;
    G.fieldEffects.push({
      type: 'resolvedCardAttribute',
      attribute: 'energyGeneration',
      targetCardId: card.gameCardId,
      sourceCardId: resolvedSourceCardId,
      sourceAbilityId: ctx?.sourceAbilityId,
      playerId,
      amount: gain,
      duration,
    });
  });

  return processed;
};

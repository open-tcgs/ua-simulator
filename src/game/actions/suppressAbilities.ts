import { releaseFrontLineReadyLinks } from '../effectResolver/automaticReady';
import { GameState, SuppressAbilitiesAction } from '@core-types';
import { findCardById, findCardContainer, resolveTargetIds } from '../effectResolver/queries';
import { ResolverContext } from '../effectResolver/types';

function resolveSuppressionDuration(duration?: SuppressAbilitiesAction['duration']) {
  if (
    duration === 'untilStartOfNextTurn' ||
    duration === 'untilEndOfTargetOwnersNextAttackPhase' ||
    duration === 'whileSourceOnField' ||
    duration === 'permanent'
  ) {
    return duration;
  }
  return 'turn';
}

function recordSelectedSuppression(
  G: GameState,
  targetCardId: string,
  action: SuppressAbilitiesAction,
  sourceCardId: string,
  playerId: string,
  sourceAbilityId?: string,
): void {
  if (!findCardById(G, targetCardId)) return;
  if (!action.suppressedTimings) releaseFrontLineReadyLinks(G, targetCardId);
  G.fieldEffects.push({
    type: 'abilitySuppression',
    targetMode: 'card',
    targetCardId,
    duration: resolveSuppressionDuration(action.duration),
    scope: action.scope,
    suppressedTimings: action.suppressedTimings,
    sourceCardId,
    sourceAbilityId,
    playerId,
    targetOwner:
      action.duration === 'untilEndOfTargetOwnersNextAttackPhase'
        ? findCardContainer(G, targetCardId)?.playerId
        : undefined,
    legacyMarker: action.duration === undefined && action.scope !== 'base' ? true : undefined,
  });
}

function addLiveFieldSuppression(
  G: GameState,
  action: SuppressAbilitiesAction,
  sourceCardId: string,
  playerId: string,
): void {
  const zones = action.restrictions?.zones;
  G.fieldEffects.push({
    type: 'abilitySuppression',
    targetMode: 'restriction',
    targetRestrictions: {
      ...action.restrictions,
      targetField: 'self',
      zones: zones?.length ? zones : ['frontLine', 'energyLine'],
    },
    suppressedTimings: action.suppressedTimings,
    scope: action.scope,
    sourceCardId,
    playerId,
    duration: 'turn',
  });
}

export const suppressAbilitiesHandler = (
  G: GameState,
  action: SuppressAbilitiesAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number => {
  if (action.targetMode === 'liveField') {
    addLiveFieldSuppression(G, action, sourceCardId, playerId);
    return 1;
  }
  const targetIds = resolveTargetIds(G, action, sourceCardId, playerId);
  for (const id of targetIds) {
    recordSelectedSuppression(G, id, action, sourceCardId, playerId, ctx?.sourceAbilityId);
  }
  return targetIds.length;
};

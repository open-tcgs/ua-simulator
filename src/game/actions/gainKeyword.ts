import { GameState, GainKeywordAction, Keyword, KeywordEntry } from '@core-types';
import {
  findCardById,
  resolveTargetIds,
  getEffectiveActionValue,
  getEffectiveRestrictions,
  matchesRestrictions,
} from '../effectResolver/queries';
import { ResolverContext } from '../effectResolver/types';
import { resolveDynamicCount } from '../effectResolver/queries/resolveDynamicCount';
import { isOwnerChosenMove } from '../effectResolver/queries/isOwnerChosenMove';

function resolveGainKeywordValue(
  G: GameState,
  action: GainKeywordAction,
  sourceCardId: string,
  playerId: string,
): Keyword | KeywordEntry | undefined {
  const value = getEffectiveActionValue(G, action, sourceCardId, playerId);
  return (value ?? action.keyword) as Keyword | KeywordEntry | undefined;
}

function scheduleFirstAttackKeyword(
  G: GameState,
  targetCardId: string,
  keyword: Keyword,
  value: number,
  sourceCardId: string,
  playerId: string,
) {
  if ((keyword !== 'snipe' && keyword !== 'impact') || G.turnHistory.attackCount[targetCardId])
    return;
  G.fieldEffects.push({
    type: 'firstAttackKeyword',
    duration: 'turn',
    sourceCardId,
    playerId,
    targetCardId,
    keyword,
    value,
  });
}

function applyKeywordToTargets(
  G: GameState,
  action: GainKeywordAction,
  targetIds: string[],
  keywordValue: Keyword,
  sourceCardId: string,
  playerId: string,
  context?: ResolverContext,
): void {
  const restrictions = getEffectiveRestrictions(
    G,
    action,
    sourceCardId,
    playerId,
    context?.triggerContext,
  );
  // These recipients were established by an earlier action. Check immunity to
  // the grant itself without treating the follow-up as another choice.
  const followsEarlierAction = action.target === 'lastChosen' || action.target === 'savedResult';
  targetIds.forEach((id) => {
    const card = findCardById(G, id);
    if (!card) return;
    if (
      !matchesRestrictions(card, restrictions, {
        G,
        playerId,
        sourceCardId,
        actionType: followsEarlierAction ? action.type : undefined,
        isAreaEffect: followsEarlierAction || isOwnerChosenMove(G, action, playerId, id),
        skipProtectionCheck: action.target === 'causalSource',
      })
    ) {
      return;
    }
    const count = action.count ?? 1;
    if (action.firstAttackThisTurn) {
      scheduleFirstAttackKeyword(G, id, keywordValue, count, sourceCardId, playerId);
    } else {
      G.fieldEffects.push({
        type: 'resolvedKeywordGrant',
        sourceCardId,
        sourceAbilityId: context?.sourceAbilityId,
        targetCardId: id,
        playerId,
        duration: action.duration === 'untilStartOfNextTurn' ? action.duration : 'turn',
        keyword: keywordValue,
        value: count,
      });
    }
  });
}

export const gainKeywordHandler = (
  G: GameState,
  action: GainKeywordAction,
  sourceCardId: string,
  playerId: string,
  _lastCount = 0,
  context?: ResolverContext,
): number => {
  const keywordValue = resolveGainKeywordValue(G, action, sourceCardId, playerId);
  const count = action.dynamicKeywordCount
    ? resolveDynamicCount(G, playerId, action.dynamicKeywordCount, sourceCardId)
    : undefined;
  if (!keywordValue || typeof keywordValue !== 'string' || count === 0) {
    return action.resultCountMode === 'preserve' ? _lastCount : 0;
  }
  const targetIds = resolveTargetIds(G, action, sourceCardId, playerId, context?.triggerContext);
  applyKeywordToTargets(
    G,
    { ...action, count: count ?? action.count },
    targetIds,
    keywordValue as Keyword,
    sourceCardId,
    playerId,
    context,
  );
  if (action.resultCountMode === 'preserve') return _lastCount;
  return targetIds.length;
};

import {
  CardInstance,
  CardRestrictions,
  GameState,
  Keyword,
  RemoveKeywordAction,
} from '@core-types';
import {
  checkRestrictions,
  findCardById,
  getEffectiveCount,
  resolveTargetIds,
} from '../effectResolver/queries';
import { getStoredKeywordEntry } from '../effectResolver/queries/resolvedKeywords';
import { clearResolvedCardEffects } from '../effectResolver/mutators/resolvedCardEffects';

const broadKeywordTargets = new Set([
  'all',
  'energyLine',
  'frontLine',
  'opponentAll',
  'opponentEnergyLine',
  'opponentFrontLine',
]);

export const removeKeywordHandler = (
  G: GameState,
  action: RemoveKeywordAction,
  sourceCardId: string,
  playerId: string,
): number => {
  const keyword = action.keyword as Keyword;
  if (action.duration !== undefined) {
    return createDurationScopedKeywordRemoval(G, action, sourceCardId, playerId, keyword);
  }

  const count = getEffectiveCount(G, action, sourceCardId, playerId);
  const removeCount = typeof count === 'number' ? count : action.count;
  const targetIds = resolveTargetIds(G, action, sourceCardId, playerId);
  let affected = 0;

  targetIds.forEach((id) => {
    const card = findCardById(G, id);
    if (!card || !checkRestrictions(G, card, action, sourceCardId, playerId)) return;
    if (removeStoredKeyword(G, card, keyword, removeCount)) affected++;
  });

  return affected;
};

function removeStoredKeyword(
  G: GameState,
  card: CardInstance,
  keyword: Keyword,
  count?: number,
): boolean {
  const current = getStoredKeywordEntry(card, keyword, G)?.value ?? 0;
  if (count !== undefined && current <= 0) return false;

  if (count === undefined || count >= current) {
    delete card.tempKeywords?.[keyword];
    clearResolvedCardEffects(
      G,
      (effect) =>
        effect.type === 'resolvedKeywordGrant' &&
        effect.targetCardId === card.gameCardId &&
        effect.keyword === keyword,
    );
    return true;
  }

  subtractStoredKeyword(G, card, keyword, current, count);
  return true;
}

function subtractStoredKeyword(
  G: GameState,
  card: CardInstance,
  keyword: Keyword,
  current: number,
  count: number,
): void {
  const next = current - count;
  const additive = keyword === 'impact+' || keyword === 'damage+';
  let remaining = count;
  const reduce = (value: number) => {
    if (!additive) return count < 0 && value === current ? next : Math.min(value, next);
    if (remaining === 0) return value;
    const consumed = Math.min(Math.max(0, value), remaining);
    remaining -= consumed;
    return value - consumed;
  };

  const legacy = card.tempKeywords?.[keyword];
  if (legacy) {
    const original = legacy.value;
    legacy.value = reduce(original);
    if (legacy.grantedValue !== undefined) {
      legacy.grantedValue = Math.max(0, legacy.grantedValue - (original - legacy.value));
    }
  }
  for (const effect of G.fieldEffects) {
    if (
      effect.type === 'resolvedKeywordGrant' &&
      effect.targetCardId === card.gameCardId &&
      effect.keyword === keyword
    ) {
      effect.value = reduce(effect.value);
    }
  }
}

function createDurationScopedKeywordRemoval(
  G: GameState,
  action: RemoveKeywordAction,
  sourceCardId: string,
  playerId: string,
  keyword: Keyword,
): number {
  if (action.duration !== 'turn') {
    throw new Error(`Unsupported duration-scoped removeKeyword duration: ${action.duration}`);
  }

  const count = getEffectiveCount(G, action, sourceCardId, playerId);
  const removeCount = typeof count === 'number' ? count : action.count;
  const targetRestrictions = buildTargetRestrictions(action);
  const targetCardIds = resolveTargetIds(G, action, sourceCardId, playerId).filter((id) => {
    const card = findCardById(G, id);
    return card && checkRestrictions(G, card, action, sourceCardId, playerId);
  });
  const usesBroadTarget = broadKeywordTargets.has(action.target ?? 'self');

  if (usesBroadTarget) {
    G.fieldEffects.push(
      buildRestrictionKeywordRemoval(
        action,
        keyword,
        removeCount,
        targetRestrictions,
        sourceCardId,
        playerId,
        G,
      ),
    );
  } else {
    G.fieldEffects.push(
      buildSnapshotKeywordRemoval(
        action,
        keyword,
        removeCount,
        targetCardIds,
        sourceCardId,
        playerId,
        G,
      ),
    );
  }

  return targetCardIds.length;
}

function buildRestrictionKeywordRemoval(
  action: RemoveKeywordAction,
  keyword: Keyword,
  count: number | undefined,
  targetRestrictions: CardRestrictions,
  sourceCardId: string,
  playerId: string,
  G: GameState,
) {
  return {
    type: 'keywordRemoval' as const,
    targetMode: 'restriction' as const,
    keyword,
    count,
    targetRestrictions,
    conditions: action.conditions ?? [],
    sourceCardId,
    sourceAbilityId: G.activeResolution?.ability?.id,
    sourceTiming: G.activeResolution?.ability?.timing,
    playerId,
    duration: action.duration as 'turn',
  };
}

function buildSnapshotKeywordRemoval(
  action: RemoveKeywordAction,
  keyword: Keyword,
  count: number | undefined,
  targetCardIds: string[],
  sourceCardId: string,
  playerId: string,
  G: GameState,
) {
  return {
    type: 'keywordRemoval' as const,
    targetMode: 'snapshot' as const,
    keyword,
    count,
    targetCardIds,
    conditions: action.conditions ?? [],
    sourceCardId,
    sourceAbilityId: G.activeResolution?.ability?.id,
    sourceTiming: G.activeResolution?.ability?.timing,
    playerId,
    duration: action.duration as 'turn',
  };
}

function buildTargetRestrictions(action: RemoveKeywordAction): CardRestrictions {
  const restrictions: CardRestrictions = { ...(action.restrictions ?? {}) };

  if (
    action.target === 'opponentAll' ||
    action.target === 'opponentFrontLine' ||
    action.target === 'opponentEnergyLine'
  ) {
    restrictions.targetField = restrictions.targetField ?? 'opponent';
  }
  if (action.target === 'opponentFrontLine') {
    restrictions.zones = restrictions.zones ?? ['frontLine'];
  }
  if (action.target === 'opponentEnergyLine') {
    restrictions.zones = restrictions.zones ?? ['energyLine'];
  }

  return restrictions;
}

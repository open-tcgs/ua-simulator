import type { CardAbility } from '../../../types/actions/publicTypes';
import type { CardInstance } from '../../../types/card/publicTypes';
import type { FieldZone } from '../../../types/gameState/field';
import type { GameState } from '../../../types/gameState/state';
import type { Keyword } from '../../../types/primitives/keywords';
import type { TriggerContext } from '../types';
import type { AbilityAction, ActionByType } from './actionLike';
import type { KeywordGrant } from './evaluatePassiveEffects';
import { getEffectiveActionValue } from './getEffectiveActionValue';
import { getTurnPlayerId } from './getTurnPlayerId';
import { liveEffectProvidersForAbility, liveFieldEffectDeclarations } from './liveEffectProviders';
import { matchesRestrictions } from './matchesRestrictions';
import { resolveDynamicCount } from './resolveDynamicCount';

type AuraAction = ActionByType<'gainKeyword'>;
type AuraDeclaration = { source: CardInstance; ability: CardAbility };
type FieldLine = Extract<FieldZone, 'frontLine' | 'energyLine'>;

// A provider cannot establish its own eligibility through a recursive keyword read.
const evaluating = new WeakMap<GameState, Map<string, Set<AuraAction>>>();

export function canGrantRequestedKeyword(
  action: AbilityAction,
  requested?: readonly Keyword[],
): action is AuraAction {
  if (action.type !== 'gainKeyword') return false;
  if (!requested) return true;
  const matches = (value: unknown) => requested.some((keyword) => keyword === value);
  return (
    matches(action.keyword) || action.conditionalValue?.some(({ value }) => matches(value)) === true
  );
}

export function getLiveFieldKeywordGrants(
  G: GameState,
  recipient: CardInstance,
  zone: FieldLine,
  requested?: readonly Keyword[],
  turnPlayerId = getTurnPlayerId(G) ?? G.turnPlayerId,
): KeywordGrant[] {
  const grants: KeywordGrant[] = [];
  for (const declaration of liveFieldEffectDeclarations(G, 'gainKeyword')) {
    const { action, playerId } = declaration;
    if (!canGrantRequestedKeyword(action, requested) || action.target !== 'all') continue;
    if (action.restrictions?.zones && !action.restrictions.zones.includes(zone)) continue;

    const grant = evaluateAura(G, recipient, declaration, action, { playerId, turnPlayerId });
    if (grant) grants.push(grant);
  }
  return grants;
}

function evaluateAura(
  G: GameState,
  recipient: CardInstance,
  { source, ability }: AuraDeclaration,
  action: AuraAction,
  scope: TriggerContext,
): KeywordGrant | undefined {
  const sourceCardId = source.gameCardId;
  const active = evaluating.get(G) ?? new Map<string, Set<AuraAction>>();
  const activeActions = active.get(sourceCardId) ?? new Set<AuraAction>();
  if (activeActions.has(action)) return undefined;
  activeActions.add(action);
  active.set(sourceCardId, activeActions);
  evaluating.set(G, active);

  try {
    if (
      !matchesRestrictions(
        recipient,
        { targetField: 'self', ...action.restrictions },
        {
          ...scope,
          G,
          sourceCardId,
          skipProtectionCheck: true,
        },
      )
    )
      return undefined;

    const eligible = liveEffectProvidersForAbility(G, source, ability, scope, {
      route: 'crossCard',
      selectAction: (candidate) => candidate === action,
    });
    if (eligible.next().done) return undefined;
    return readGrant(G, action, sourceCardId, scope);
  } finally {
    activeActions.delete(action);
    if (activeActions.size === 0) active.delete(sourceCardId);
    if (active.size === 0) evaluating.delete(G);
  }
}

function readGrant(
  G: GameState,
  action: AuraAction,
  sourceCardId: string,
  scope: TriggerContext,
): KeywordGrant | undefined {
  const keyword = getEffectiveActionValue(G, action, sourceCardId, scope.playerId, scope);
  if (typeof keyword !== 'string') return undefined;
  const value = action.dynamicKeywordCount
    ? resolveDynamicCount(G, scope.playerId, action.dynamicKeywordCount, sourceCardId)
    : (action.count ?? 1);
  return value === 0 ? undefined : { keyword: keyword as Keyword, value, conditionMet: true };
}

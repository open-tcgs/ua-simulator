import { CardAbility, GainAbilityAction, GameState } from '@core-types';
import {
  findCardById,
  resolveTargetIds,
  getEffectiveRestrictions,
  matchesRestrictions,
} from '../effectResolver/queries';
import { ResolverContext } from '../effectResolver/types';
import { identifyGrantedBpAura } from '../effectResolver/passiveFieldEffects/statModifier';
import { recordResolvedAbilityGrant } from '../effectResolver/mutators/resolvedAbilityGrants';
import { findCopyableAbility } from '../effectResolver/queries/findCopyableAbility';

function deriveGrantedAbility(
  G: GameState,
  action: GainAbilityAction,
  duration: GainAbilityAction['duration'],
): CardAbility | undefined {
  const sourceId = action.chosenTargets?.[0];
  if (!sourceId || !action.deriveFromSource) return undefined;

  const sourceCard = findCardById(G, sourceId);
  if (!sourceCard) return undefined;
  const ability = findCopyableAbility(G, sourceCard, action.deriveFromSource);
  if (!ability) return undefined;

  return {
    ...ability,
    id: `${ability.id}-copied-from-${sourceId}`,
    duration: duration ?? ability.duration,
  };
}

function resolveGainAbilityTargets(
  G: GameState,
  action: GainAbilityAction,
  sourceCardId: string,
  playerId: string,
  context?: ResolverContext,
): string[] {
  if (action.deriveFromSource && action.target === 'self') return [sourceCardId];
  const ids = resolveTargetIds(G, action, sourceCardId, playerId, context?.triggerContext);
  if (ids.length === 0 && !action.target) return [sourceCardId];
  return ids;
}

function grantAbilityToTargets(
  G: GameState,
  action: GainAbilityAction,
  targetIds: string[],
  sourceCardId: string,
  playerId: string,
  context?: ResolverContext,
): number {
  const restrictions = getEffectiveRestrictions(
    G,
    action,
    sourceCardId,
    playerId,
    context?.triggerContext,
  );
  let grantedCount = 0;
  targetIds.forEach((id) => {
    const card = findCardById(G, id);
    const grantedAbility =
      action.grantedAbility || deriveGrantedAbility(G, action, action.duration);
    if (!card || !grantedAbility) return;
    if (
      !action.deriveFromSource &&
      !matchesRestrictions(card, restrictions, {
        G,
        playerId,
        sourceCardId,
        skipProtectionCheck: action.target === 'causalSource',
      })
    ) {
      return;
    }
    const ability = {
      ...grantedAbility,
      id:
        'oncePerTurn' in grantedAbility && grantedAbility.oncePerTurn
          ? `${grantedAbility.id}-granted-to-${id}-by-${sourceCardId}`
          : grantedAbility.id,
      duration: action.duration ?? grantedAbility.duration,
    } as CardAbility;
    recordResolvedAbilityGrant(G, identifyGrantedBpAura(G, card, ability), {
      targetCardId: id,
      sourceCardId,
      sourceAbilityId: context?.sourceAbilityId,
      playerId,
    });
    grantedCount += 1;
  });
  return grantedCount;
}

export const gainAbilityHandler = (
  G: GameState,
  action: GainAbilityAction,
  sourceCardId: string,
  playerId: string,
  _lastCount = 0,
  context?: ResolverContext,
): number => {
  const targetIds = resolveGainAbilityTargets(G, action, sourceCardId, playerId, context);
  const grantedCount = grantAbilityToTargets(G, action, targetIds, sourceCardId, playerId, context);
  if (action.resultCountMode === 'preserve') return _lastCount;
  return grantedCount;
};

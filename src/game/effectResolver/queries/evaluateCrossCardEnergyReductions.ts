import type { CardInstance, GameState, RequiredEnergyReductionScope } from '@core-types';
import { getPlayerField } from './getPlayerField';
import { matchesRestrictions } from './matchesRestrictions';
import { fieldEffectSources, liveEffectProviders } from './liveEffectProviders';
import { getEffectiveActionValue } from './getEffectiveActionValue';
import type { AbilityAction, ActionByType } from './actionLike';
import { findCardContainer } from './findCardContainer';

function isCrossCardReduction(
  action: AbilityAction,
): action is ActionByType<'reduceRequiredEnergy'> {
  return action.type === 'reduceRequiredEnergy' && action.target !== 'self';
}

function isSelectedRaidBase(
  G: GameState,
  sourceCard: CardInstance,
  playerId: string,
  scope: RequiredEnergyReductionScope,
  raidBaseCardId?: string,
): boolean {
  if (scope !== 'raid' || sourceCard.gameCardId !== raidBaseCardId) return false;
  const field = getPlayerField(G, playerId);
  return [...field.frontLine, ...field.energyLine].some(
    (card) => card?.gameCardId === raidBaseCardId,
  );
}

function isEnergyScopeEligible(
  G: GameState,
  action: ActionByType<'reduceRequiredEnergy'>,
  sourceCard: CardInstance,
  playerId: string,
  requiredEnergyScope: RequiredEnergyReductionScope | 'field',
  raidBaseCardId?: string,
): boolean {
  if (requiredEnergyScope === 'field') return !action.appliesTo && !action.raidBase;
  if (action.appliesTo && !action.appliesTo.includes(requiredEnergyScope)) return false;
  if (
    action.raidBase === 'self' &&
    !isSelectedRaidBase(G, sourceCard, playerId, requiredEnergyScope, raidBaseCardId)
  )
    return false;
  return true;
}

/**
 * Field-only auras must not leak into hand/deck/sideline evaluation: enforce
 * restrictions.zones against the target's actual container zone. Actions
 * without a zones list match everywhere, as before.
 */
function matchesAuraZones(
  G: GameState,
  action: ActionByType<'reduceRequiredEnergy'>,
  targetCard: CardInstance,
): boolean {
  const zones = action.restrictions?.zones;
  if (!zones || zones.length === 0) return true;
  const container = findCardContainer(G, targetCard.gameCardId);
  return !!container && (zones as string[]).includes(container.zone);
}

/** Only collect non-self reductions so unrelated conditions cannot reenter numeric evaluation. */
export function evaluateCrossCardEnergyReductions(
  G: GameState,
  targetCard: CardInstance,
  playerId: string,
  turnPlayerId?: string,
  requiredEnergyScope: RequiredEnergyReductionScope | 'field' = 'play',
  raidBaseCardId?: string,
): { energyReduction: number } {
  let energyReduction = 0;
  for (const source of fieldEffectSources(G, playerId)) {
    if (source.gameCardId === targetCard.gameCardId) continue;
    const providers = liveEffectProviders(
      G,
      source,
      { playerId, turnPlayerId },
      {
        route: 'crossCard',
        selectAction: isCrossCardReduction,
        allowsOperation: (action) =>
          action.type === 'reduceRequiredEnergy' &&
          isEnergyScopeEligible(G, action, source, playerId, requiredEnergyScope, raidBaseCardId),
      },
    );

    for (const { action, sourceCardId } of providers) {
      if (action.type !== 'reduceRequiredEnergy') continue;
      if (!matchesRestrictions(targetCard, action.restrictions, { G, sourceCardId })) continue;
      if (!matchesAuraZones(G, action, targetCard)) continue;
      const value = getEffectiveActionValue(G, action, sourceCardId, playerId);
      energyReduction += value === undefined ? 1 : Number(value);
    }
  }
  return { energyReduction };
}

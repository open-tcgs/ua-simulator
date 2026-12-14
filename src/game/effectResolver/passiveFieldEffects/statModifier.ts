import { CardAbility, CardInstance, CardRestrictions, GameState } from '@core-types';
import { conditionsMet } from '../queries/conditions';
import { isPassiveAbilitySuppressed } from '../queries/isAbilitySuppressed';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { isTargetProtected } from '../queries/isTargetProtected';
import { findCardContainer } from '../queries/findCardContainer';
import { getAllAbilities, getGameCardId } from '../../selectors/cardRuntime';
import { liveFieldEffectDeclarations } from '../queries/liveEffectProviders';
import {
  assertFieldEffectSafeConditions,
  assertFieldEffectSafeRestrictions,
  getValidSourceCard,
  isPassiveFieldEffectAbility,
  isTimingActive,
  PassiveAction,
  sourceHasActiveAbility,
  StatModifierEffect,
} from './passiveEffects.shared';

export function buildStatModifierEffect(
  sourceCard: CardInstance,
  ability: CardAbility,
  action: PassiveAction,
  playerId: string,
): StatModifierEffect | null {
  if (action.type !== 'modifyBP' || action.target !== 'all') return null;
  assertFieldEffectSafeConditions(ability.conditions ?? []);
  assertFieldEffectSafeConditions(action.conditions ?? []);
  assertFieldEffectSafeRestrictions(action.restrictions);
  const amount = action.amount;
  if (amount === undefined) {
    throw new Error(
      `Passive BP field effect ${ability.id} must use a static amount in the first implementation slice.`,
    );
  }
  return {
    type: 'statModifier',
    stat: 'bp',
    amount,
    targetRestrictions: action.restrictions ?? {},
    conditions: [...(ability.conditions ?? []), ...(action.conditions ?? [])],
    sourceCardId: getGameCardId(sourceCard),
    sourceAbilityId: ability.id,
    sourceTiming: ability.timing,
    playerId,
    duration: 'whileSourceOnField',
  };
}

export function identifyGrantedBpAura(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
): CardAbility {
  if (!isPassiveFieldEffectAbility(ability)) return ability;
  const source = findCardContainer(G, getGameCardId(card));
  if (source?.zone !== 'frontLine' && source?.zone !== 'energyLine') return ability;
  if (!ability.actions.some((action) => action.type === 'modifyBP' && action.target === 'all')) {
    return ability;
  }
  return { ...ability, id: getAvailableAbilityId(G, card, ability.id) };
}

function getAvailableAbilityId(G: GameState, card: CardInstance, abilityId: string): string {
  const existingIds = new Set(getAllAbilities(card, G).map(({ id }) => id));
  let candidate = abilityId;
  for (let index = 1; existingIds.has(candidate); index++) {
    candidate = `${abilityId}-grant-${index}`;
  }
  return candidate;
}

export function pruneExpiredStatModifiers(G: GameState): void {
  G.fieldEffects = G.fieldEffects.filter((effect) => {
    if (effect.type !== 'statModifier') return true;
    const source = getValidSourceCard(G, effect);
    return (
      !!source && sourceHasActiveAbility(source, effect.sourceAbilityId, effect.sourceTiming, G)
    );
  });
}

export function getActiveBpStatModifierAmount(
  G: GameState,
  targetCard: CardInstance,
  turnPlayerId: string,
): number {
  let total = 0;
  for (const { source, ability, effect } of liveBpAuraDescriptors(G)) {
    if (isPassiveAbilitySuppressed(G, source, ability)) continue;
    if (!isTimingActive(effect.sourceTiming, effect.playerId, turnPlayerId)) continue;
    if (
      !conditionsMet(
        G,
        { conditions: effect.conditions ?? [] },
        effect.sourceCardId,
        effect.playerId,
        { turnPlayerId, playerId: effect.playerId },
      )
    )
      continue;
    if (!matchesStatModifierTarget(G, targetCard, effect)) continue;
    if (
      effect.amount < 0 &&
      isTargetProtected(
        G,
        targetCard,
        effect.sourceCardId,
        effect.playerId,
        'modifyBP',
        undefined,
        'ability',
        turnPlayerId,
        true,
        effect.amount,
      )
    )
      continue;
    total += effect.amount;
  }
  return total;
}

/** The descriptor shape is kept for released clients. Live declarations own its values. */
export function* liveBpAuraDescriptors(G: GameState) {
  for (const { source, ability, action, playerId } of liveFieldEffectDeclarations(G, 'modifyBP')) {
    const effect = buildStatModifierEffect(source, ability, action, playerId);
    if (effect) yield { source, ability, effect };
  }
}

function matchesStatModifierTarget(
  G: GameState,
  card: CardInstance,
  effect: StatModifierEffect,
): boolean {
  return (
    matchesStatModifierZones(G, card, effect.targetRestrictions.zones) &&
    matchesRestrictions(card, effect.targetRestrictions, {
      G,
      playerId: effect.playerId,
      sourceCardId: effect.sourceCardId,
      skipProtectionCheck: true,
    })
  );
}

function matchesStatModifierZones(
  G: GameState,
  card: CardInstance,
  zones: CardRestrictions['zones'],
): boolean {
  if (!zones?.length) return true;
  const location = findCardContainer(G, getGameCardId(card));
  if (!location) return false;
  if (zones.some((zone) => zone === location.zone)) return true;
  if (location.zone !== 'under' || !location.parentCardId) return false;
  // Under-cards inherit the host's field line for effective BP.
  const hostZone = findCardContainer(G, location.parentCardId)?.zone;
  return zones.some((zone) => zone === hostZone);
}

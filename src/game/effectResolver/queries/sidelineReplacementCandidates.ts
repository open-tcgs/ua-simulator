import type { CardAbility, EffectAction } from '../../../types/actions/publicTypes';
import type { GameState } from '../../../types/gameState/state';
import type { ZoneChangeCause } from '../../../types/primitives/zoneChangeCause';
import type { CardRestrictions } from '../../../types/rules/restrictions/schema';
import type { CardInstance } from '../../atoms/runtimeCard';
import { conditionsMet } from './conditions';
import { fieldEffectSources, liveEffectAbilities } from './liveEffectProviders';
import { matchesRestrictions } from './matchesRestrictions';
import { findCardContainer } from './findCardContainer';
import { getSidelineReplacementPaymentCard } from './sidelineReplacementPayment';
import { findDoesNotLeaveReplacement } from './findDoesNotLeaveReplacement';

type SidelineSourceAction = Extract<
  EffectAction,
  { type: 'replacementEffect'; effectType: 'sidelineSourceInstead' }
>;
type SidelineRaidBaseAction = Extract<
  EffectAction,
  { type: 'replacementEffect'; effectType: 'sidelineRaidBaseInstead' }
>;
type SidelineReplacementAction = SidelineSourceAction | SidelineRaidBaseAction;

export type SidelineReplacementCandidate = {
  sourceCardId: string;
  abilityId: string;
  playerId: string;
  validReplacementCardIds: string[];
  effectType: SidelineReplacementAction['effectType'];
  directRaidBaseCardId?: string;
  providerAbility?: CardAbility;
};

function isAbilityAvailable(G: GameState, ability: CardAbility, playerId: string): boolean {
  if (ability.oncePerTurn && G.turnHistory.usedAbilities.includes(ability.id)) return false;
  return (
    !ability.namedOPT ||
    !G.turnHistory.usedNamedAbilities.includes(`${playerId}:${ability.namedOPT}`)
  );
}

function isEligibleDeparture(toZone: string, cause: ZoneChangeCause | undefined): boolean {
  return (
    toZone === 'sidelined' && cause?.category !== 'cost' && cause?.kind !== 'bpReductionToZero'
  );
}

function getDirectRaidBase(card: CardInstance): CardInstance | undefined {
  if (!card.isRaided || !card.raidedCard) return undefined;
  return card.cardsUnder?.find((underCard) => underCard.gameCardId === card.raidedCard);
}

function getReplacementAction(ability: CardAbility): SidelineReplacementAction | undefined {
  return ability.actions.find(
    (action): action is SidelineReplacementAction =>
      action.type === 'replacementEffect' &&
      (action.effectType === 'sidelineSourceInstead' ||
        action.effectType === 'sidelineRaidBaseInstead'),
  );
}

function canProtectTarget(
  G: GameState,
  protectedCard: CardInstance,
  provider: CardInstance,
  action: SidelineReplacementAction,
  playerId: string,
): boolean {
  const location = findCardContainer(G, protectedCard.gameCardId);
  if (
    !location ||
    location.playerId !== playerId ||
    (location.zone !== 'frontLine' && location.zone !== 'energyLine')
  )
    return false;
  return matchesProtectedRestrictions(
    G,
    protectedCard,
    provider.gameCardId,
    playerId,
    location.zone,
    action.protectedRestrictions,
  );
}

function matchesProtectedRestrictions(
  G: GameState,
  card: CardInstance,
  sourceCardId: string,
  playerId: string,
  zone: string,
  restrictions: CardRestrictions,
): boolean {
  const { anyOf, ...baseRestrictions } = restrictions;
  if (
    baseRestrictions.zones &&
    !baseRestrictions.zones.includes(zone as (typeof baseRestrictions.zones)[number])
  ) {
    return false;
  }
  if (
    !matchesRestrictions(card, baseRestrictions, {
      G,
      playerId,
      sourceCardId,
      skipProtectionCheck: true,
    })
  ) {
    return false;
  }
  return (
    !anyOf?.length ||
    anyOf.some((entry) =>
      matchesProtectedRestrictions(G, card, sourceCardId, playerId, zone, entry),
    )
  );
}

function candidateForAction(
  G: GameState,
  provider: CardInstance,
  ability: CardAbility,
  action: SidelineReplacementAction,
  source: { playerId: string; zone: string },
): SidelineReplacementCandidate | undefined {
  return action.effectType === 'sidelineSourceInstead'
    ? getSourceReplacementCandidate(G, provider, ability, source)
    : getRaidBaseReplacementCandidate(G, provider, ability, source);
}

function getEligibleProviderAbilities(
  G: GameState,
  protectedCard: CardInstance,
  provider: CardInstance,
  playerId: string,
  turnPlayerId?: string,
) {
  return liveEffectAbilities(
    G,
    provider,
    { playerId, turnPlayerId },
    {
      route: 'crossCard',
      selectAbility: (ability) => {
        const action = getReplacementAction(ability);
        return (
          !!action &&
          canProtectTarget(G, protectedCard, provider, action, playerId) &&
          isAbilityAvailable(G, ability, playerId)
        );
      },
    },
  );
}

function getSourceReplacementCandidate(
  G: GameState,
  provider: CardInstance,
  ability: CardAbility,
  source: { playerId: string; zone: string },
): SidelineReplacementCandidate | undefined {
  if (findCardContainer(G, provider.gameCardId)?.zone !== 'frontLine') return undefined;
  if (
    !getSidelineReplacementPaymentCard(
      G,
      provider.gameCardId,
      source.playerId,
      'source',
      provider.gameCardId,
    )
  ) {
    return undefined;
  }
  const providerLocation = findCardContainer(G, provider.gameCardId);
  if (
    providerLocation &&
    findDoesNotLeaveReplacement(
      G,
      provider,
      { playerId: source.playerId, zone: providerLocation.zone },
      'sidelined',
      {
        category: 'ability',
        kind: 'directSideline',
        sourcePlayerId: source.playerId,
        sourceCardId: provider.gameCardId,
      },
    )
  ) {
    return undefined;
  }
  return {
    sourceCardId: provider.gameCardId,
    abilityId: ability.id,
    playerId: source.playerId,
    validReplacementCardIds: [provider.gameCardId],
    effectType: 'sidelineSourceInstead',
    providerAbility: JSON.parse(JSON.stringify(ability)) as CardAbility,
  };
}

function getRaidBaseReplacementCandidate(
  G: GameState,
  provider: CardInstance,
  ability: CardAbility,
  source: { playerId: string; zone: string },
): SidelineReplacementCandidate | undefined {
  const providerZone = findCardContainer(G, provider.gameCardId)?.zone;
  if (providerZone !== 'frontLine' && providerZone !== 'energyLine') return undefined;
  const directRaidBase = getDirectRaidBase(provider);
  if (!directRaidBase) return undefined;
  if (
    !getSidelineReplacementPaymentCard(
      G,
      provider.gameCardId,
      source.playerId,
      'raidBase',
      directRaidBase.gameCardId,
    )
  ) {
    return undefined;
  }
  return {
    sourceCardId: provider.gameCardId,
    abilityId: ability.id,
    playerId: source.playerId,
    validReplacementCardIds: [directRaidBase.gameCardId],
    effectType: 'sidelineRaidBaseInstead',
    directRaidBaseCardId: directRaidBase.gameCardId,
    providerAbility: JSON.parse(JSON.stringify(ability)) as CardAbility,
  };
}

/** Finds the first legal Ace/Blaze sideline replacement before the departure commits. */
export function getSidelineReplacementCandidate(
  G: GameState,
  protectedCard: CardInstance,
  source: { playerId: string; zone: string },
  toZone: string,
  cause: ZoneChangeCause | undefined,
  turnPlayerId?: string,
  bypassReplacementSourceIds: string[] = [],
  expectedProviderSourceId?: string,
): SidelineReplacementCandidate | undefined {
  if (!isEligibleDeparture(toZone, cause)) return undefined;
  const { playerId } = source;
  const providers = Array.from(fieldEffectSources(G, playerId, ['frontLine', 'energyLine'])).filter(
    (provider) =>
      !bypassReplacementSourceIds.includes(provider.gameCardId) &&
      (!expectedProviderSourceId || provider.gameCardId === expectedProviderSourceId),
  );
  for (const provider of providers) {
    for (const ability of getEligibleProviderAbilities(
      G,
      protectedCard,
      provider,
      playerId,
      turnPlayerId,
    )) {
      const action = getReplacementAction(ability);
      if (!action) continue;
      if (!conditionsMet(G, action, provider.gameCardId, playerId, { playerId, turnPlayerId }))
        continue;
      const candidate = candidateForAction(G, provider, ability, action, source);
      if (candidate) return candidate;
    }
  }
  return undefined;
}

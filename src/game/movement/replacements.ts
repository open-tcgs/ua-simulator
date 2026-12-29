import { optionalCardDefinition, resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import type { CardAbility, EffectAction } from '../../types/actions/publicTypes';
import type { DepartureReplacementCost } from '../../types/actions/replacementEffect';
import type { Field } from '../../types/gameState/field';
import type { PendingMoveReplacement } from '../../types/gameState/resolution/pendingMoveReplacement';
import type { GameState } from '../../types/gameState/state';
import type { ZoneChangeCause } from '../../types/primitives/zoneChangeCause';
import type { CardInstance } from '../atoms/runtimeCard';
import { createResolutionDecision } from '../effectResolver/logic/resolutionDecision';
import {
  canSearchUnderCardMoveReplacement,
  findUnderCardSelfMoveReplacement,
} from '../effectResolver/mutators/underCardSidelineReplacement';
import { canMoveAutomaticLineSource } from '../effectResolver/queries/canMoveAutomaticLineSource';
import { canEnterFieldZone } from '../effectResolver/queries/canEnterFieldZone';
import { canAffordCost } from '../effectResolver/queries/canAffordCost';
import { conditionsMet } from '../effectResolver/queries/conditions';
import { isTimingActive } from '../effectResolver/queries/evaluatePassiveEffects';
import { findCardById } from '../effectResolver/queries/findCardById';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { getLiveRaidBase } from '../effectResolver/queries/getRaidStackPlayTargets';
import { getAttacker } from '../effectResolver/queries/getAttacker';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import { getTurnPlayerId } from '../effectResolver/queries/getTurnPlayerId';
import { isPassiveAbilitySuppressed } from '../effectResolver/queries/isAbilitySuppressed';
import { matchesRestrictions } from '../effectResolver/queries/matchesRestrictions';
import { getSidelineReplacementCandidate } from '../effectResolver/queries/sidelineReplacementCandidates';
import type { ResolutionResult, ResolverContext, TriggerContext } from '../effectResolver/types';
import {
  getAllAbilities,
  isCardAbilitiesSuppressed,
  isCardBaseSuppressed,
} from '../selectors/cardRuntime';

type ReplacementOfferOptions = {
  privateGroupDestinationId?: string;
  replacementPayment?: boolean;
};

function isInterruptibleSidelineMove(toZone: string, cause: ZoneChangeCause | undefined): boolean {
  if (toZone !== 'sidelined') return false;
  if (cause?.category === 'ability' && cause.kind === 'directSideline') return true;
  return cause?.category === 'rule' && cause.kind === 'bpReductionToZero' && !!cause.sourceCardId;
}

function isInterruptibleHandMove(toZone: string, cause: ZoneChangeCause | undefined): boolean {
  return toZone === 'hand' && cause?.category === 'ability';
}

type SidelineHandCardReplacementAction = Extract<EffectAction, { type: 'replacementEffect' }> & {
  effectType: 'sidelineHandCardInstead';
};

type SidelineOtherReplacementAction = Extract<EffectAction, { type: 'replacementEffect' }> & {
  effectType: 'sidelineOtherInstead';
};

function getReplacementAction(ability: CardAbility): SidelineHandCardReplacementAction | undefined {
  return ability.actions.find(
    (action): action is SidelineHandCardReplacementAction =>
      action.type === 'replacementEffect' && action.effectType === 'sidelineHandCardInstead',
  );
}

type SacrificeReplacementAction = Extract<EffectAction, { type: 'replacementEffect' }> & {
  effectType: 'sacrificeInstead' | 'sidelineLifeCardInstead';
};

function isSacrificeReplacementAction(action: EffectAction): action is SacrificeReplacementAction {
  return (
    action.type === 'replacementEffect' &&
    (action.effectType === 'sacrificeInstead' || action.effectType === 'sidelineLifeCardInstead')
  );
}

function getSacrificeReplacementAction(
  ability: CardAbility,
): SacrificeReplacementAction | undefined {
  return ability.actions.find(isSacrificeReplacementAction);
}

function getSidelineOtherReplacementAction(
  ability: CardAbility,
): SidelineOtherReplacementAction | undefined {
  return ability.actions.find(
    (action): action is SidelineOtherReplacementAction =>
      action.type === 'replacementEffect' && action.effectType === 'sidelineOtherInstead',
  );
}

function getValidSidelineOtherReplacementCardIds(
  G: GameState,
  protectedCard: CardInstance,
  playerId: string,
  action: SidelineOtherReplacementAction,
): string[] {
  const field = getPlayerField(G, playerId);
  const eligibleZones = action.replacementRestrictions?.zones;
  const eligibleCards = [
    ...(eligibleZones?.includes('frontLine') !== false ? field.frontLine : []),
    ...(eligibleZones?.includes('energyLine') ? field.energyLine : []),
  ];

  return eligibleCards
    .filter((card) => card.gameCardId !== protectedCard.gameCardId)
    .filter((card) =>
      matchesRestrictions(card, action.replacementRestrictions, {
        G,
        playerId,
        sourceCardId: protectedCard.gameCardId,
        skipProtectionCheck: true,
      }),
    )
    .map((card) => card.gameCardId);
}

function getValidHandReplacementCardIds(
  G: GameState,
  playerId: string,
  action: SidelineHandCardReplacementAction,
): string[] {
  const restrictions = action.restrictions;
  if (restrictions?.zones && !restrictions.zones.includes('hand')) return [];

  const field = getPlayerField(G, playerId);
  return field.hand
    .filter((card) =>
      matchesRestrictions(card, restrictions, {
        G,
        playerId,
        sourceCardId: card.gameCardId,
        skipProtectionCheck: true,
      }),
    )
    .map((card) => card.gameCardId);
}

type RaidTopSidelineReplacementAction = Extract<
  EffectAction,
  { type: 'replacementEffect'; effectType: 'raidTopSidelineInstead' }
>;

type RaidTopReturnToHandReplacementAction = Extract<
  EffectAction,
  { type: 'replacementEffect'; effectType: 'raidTopReturnToHandInstead' }
>;

function getRaidTopSidelineReplacementAction(
  ability: CardAbility,
): RaidTopSidelineReplacementAction | undefined {
  return ability.actions.find(
    (action): action is RaidTopSidelineReplacementAction =>
      action.type === 'replacementEffect' && action.effectType === 'raidTopSidelineInstead',
  );
}

function getRaidTopReturnToHandReplacementAction(
  ability: CardAbility,
): RaidTopReturnToHandReplacementAction | undefined {
  return ability.actions.find(
    (action): action is RaidTopReturnToHandReplacementAction =>
      action.type === 'replacementEffect' && action.effectType === 'raidTopReturnToHandInstead',
  );
}

function getValidRaidTopHandReplacementCardIds(
  G: GameState,
  playerId: string,
  action: RaidTopSidelineReplacementAction,
): string[] {
  const field = getPlayerField(G, playerId);
  return field.hand
    .filter((card) =>
      matchesRestrictions(card, action.replacementRestrictions, {
        G,
        playerId,
        sourceCardId: card.gameCardId,
        skipProtectionCheck: true,
      }),
    )
    .map((card) => card.gameCardId);
}

export function isMoveReplacementAbilityAvailable(
  G: GameState,
  ability: CardAbility,
  playerId: string,
): boolean {
  if (ability.oncePerTurn && G.turnHistory.usedAbilities.includes(ability.id)) return false;
  return (
    !ability.namedOPT ||
    !G.turnHistory.usedNamedAbilities.includes(`${playerId}:${ability.namedOPT}`)
  );
}

function canUseMoveReplacementAbility(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  source: { playerId: string; zone: string },
  turnPlayerId?: string,
  triggerContext?: TriggerContext,
): boolean {
  return (
    !isPassiveAbilitySuppressed(G, card, ability) &&
    isMoveReplacementAbilityAvailable(G, ability, source.playerId) &&
    isTimingActive(ability, source.playerId, turnPlayerId) &&
    conditionsMet(G, ability, card.gameCardId, source.playerId, triggerContext)
  );
}

function getMoveReplacementForAbility(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  toZone?: string,
  triggerContext?: TriggerContext,
) {
  const action = getReplacementAction(ability);
  if (!action || !conditionsMet(G, action, card.gameCardId, playerId, triggerContext))
    return undefined;

  const departureDestinations = action.departureDestinations ?? ['sidelined'];
  if (toZone && !(departureDestinations as readonly string[]).includes(toZone)) return undefined;

  const validReplacementCardIds = getValidHandReplacementCardIds(G, playerId, action);
  if (validReplacementCardIds.length === 0) return undefined;

  return {
    sourceCardId: card.gameCardId,
    abilityId: ability.id,
    playerId,
    validReplacementCardIds,
    effectType: 'sidelineHandCardInstead' as const,
  };
}

function getSidelineOtherReplacementForAbility(
  G: GameState,
  protectedCard: CardInstance,
  ability: CardAbility,
  playerId: string,
  triggerContext?: TriggerContext,
) {
  const action = getSidelineOtherReplacementAction(ability);
  if (!action || !conditionsMet(G, action, protectedCard.gameCardId, playerId, triggerContext))
    return undefined;
  if (!matchesDepartureCauses(G, action, triggerContext?.zoneChangeCause, playerId))
    return undefined;

  const validReplacementCardIds = getValidSidelineOtherReplacementCardIds(
    G,
    protectedCard,
    playerId,
    action,
  );
  if (validReplacementCardIds.length === 0) return undefined;

  return {
    sourceCardId: protectedCard.gameCardId,
    abilityId: ability.id,
    playerId,
    validReplacementCardIds,
    effectType: 'sidelineOtherInstead' as const,
  };
}

function getQualifyingDirectRaidBase(
  G: GameState,
  card: CardInstance,
  playerId: string,
  action: RaidTopSidelineReplacementAction,
): CardInstance | undefined {
  if (!card.isRaided || !card.raidedCard || !card.cardsUnder) return undefined;
  const [directRaidBase] = card.cardsUnder;
  if (!directRaidBase || directRaidBase.gameCardId !== card.raidedCard) return undefined;
  return matchesRestrictions(directRaidBase, action.directRaidBaseRestrictions, {
    G,
    playerId,
    sourceCardId: card.gameCardId,
    skipProtectionCheck: true,
  })
    ? directRaidBase
    : undefined;
}

function getOpponentControllerId(G: GameState, playerId: string): string | undefined {
  const primaryPlayerId = G.playerId ?? '0';
  const secondaryPlayerId = G.playerTwoId ?? '1';
  if (playerId === primaryPlayerId) return secondaryPlayerId;
  if (playerId === secondaryPlayerId) return primaryPlayerId;
  return undefined;
}

function isQualifyingRaidTopDeparture(
  G: GameState,
  action: RaidTopSidelineReplacementAction,
  cause: ZoneChangeCause | undefined,
  playerId: string,
): boolean {
  if (cause?.category === 'battle') return action.departureCauses.includes('battle');
  const opponentControllerId = getOpponentControllerId(G, playerId);
  return (
    cause?.category === 'ability' &&
    !!opponentControllerId &&
    cause.sourcePlayerId === opponentControllerId &&
    action.departureCauses.includes('opponentAbility')
  );
}

function getRaidTopSidelineReplacementForAbility(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  source: { zone: string },
  toZone: string,
  cause: ZoneChangeCause | undefined,
):
  | {
      sourceCardId: string;
      abilityId: string;
      playerId: string;
      validReplacementCardIds: string[];
      effectType: 'raidTopSidelineInstead';
      directRaidBaseCardId: string;
    }
  | undefined {
  const action = getRaidTopSidelineReplacementAction(ability);
  if (!action) return undefined;
  if (source.zone !== 'frontLine' && source.zone !== 'energyLine') return undefined;
  if (!['sidelined', 'removal', 'hand', 'deck', 'life'].includes(toZone)) return undefined;
  const directRaidBase = getQualifyingDirectRaidBase(G, card, playerId, action);
  if (!directRaidBase || !isQualifyingRaidTopDeparture(G, action, cause, playerId))
    return undefined;

  const validReplacementCardIds = getValidRaidTopHandReplacementCardIds(G, playerId, action);
  if (validReplacementCardIds.length === 0) return undefined;

  return {
    sourceCardId: card.gameCardId,
    abilityId: ability.id,
    playerId,
    validReplacementCardIds,
    effectType: 'raidTopSidelineInstead',
    directRaidBaseCardId: directRaidBase.gameCardId,
  };
}

function getRaidTopReturnToHandReplacementForAbility(
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  source: { zone: string },
  toZone: string,
): { sourceCardId: string; abilityId: string; playerId: string } | undefined {
  const action = getRaidTopReturnToHandReplacementAction(ability);
  if (!action) return undefined;
  if (source.zone !== 'frontLine' && source.zone !== 'energyLine') return undefined;
  if (!['sidelined', 'removal', 'hand', 'deck', 'life', 'under'].includes(toZone)) return undefined;
  if (!card.isRaided || !card.raidedCard || !card.cardsUnder) return undefined;
  const [directBase] = card.cardsUnder;
  if (!directBase || directBase.gameCardId !== card.raidedCard) return undefined;

  return { sourceCardId: card.gameCardId, abilityId: ability.id, playerId };
}

function canSearchMoveReplacement(
  toZone: string,
  cause: ZoneChangeCause | undefined,
  sourceZone: string,
  cardId: string,
  bypassReplacementSourceIds: string[],
): boolean {
  const isEligibleDestination =
    isInterruptibleSidelineMove(toZone, cause) || isInterruptibleHandMove(toZone, cause);
  const isFieldZone = sourceZone === 'frontLine' || sourceZone === 'energyLine';
  return isEligibleDestination && isFieldZone && !bypassReplacementSourceIds.includes(cardId);
}

function fieldAllowsDestinationReplacement(G: GameState, field: Field, toZone: string): boolean {
  const cards = [...field.frontLine, ...field.energyLine].filter(Boolean);
  return cards.some((card) =>
    getAllAbilities(card, G).some(
      (ability) =>
        !isPassiveAbilitySuppressed(G, card, ability) &&
        ability.actions.some(
          (action) =>
            isSacrificeReplacementAction(action) && isEligibleSacrificeDestination(action, toZone),
        ),
    ),
  );
}

function canSearchSacrificeMoveReplacement(
  G: GameState,
  field: Field,
  toZone: string,
  cause: ZoneChangeCause | undefined,
  sourcePlayerId: string,
  allowOwnAbility: boolean,
): boolean {
  return (
    cause?.category === 'ability' &&
    (allowOwnAbility || isOpponentAbilityMove(G, sourcePlayerId, cause)) &&
    ['sidelined', 'removal', 'hand', 'deck', 'life', 'under'].includes(toZone) &&
    fieldAllowsDestinationReplacement(G, field, toZone)
  );
}

function isOpponentAbilityMove(
  G: GameState,
  sourcePlayerId: string,
  cause?: ZoneChangeCause,
): boolean {
  if (cause?.sourcePlayerId) {
    return cause.sourcePlayerId !== sourcePlayerId;
  }
  return !!G.activeResolution?.playerId && G.activeResolution.playerId !== sourcePlayerId;
}

function isTriggerMovementCause(G: GameState, cause: ZoneChangeCause | undefined): boolean {
  if (!cause) return false;
  if (cause.category !== 'ability') return false;
  if (cause.timing !== 'onTrigger') return false;
  const actuallyResolvingAbilityId = G.activeResolution?.ability?.id;
  if (
    !cause.sourceAbilityId ||
    !actuallyResolvingAbilityId ||
    cause.sourceAbilityId !== actuallyResolvingAbilityId
  ) {
    return false;
  }
  return true;
}

function isOpponentTriggerMovementCause(
  G: GameState,
  cause: ZoneChangeCause | undefined,
  cardOwnerPlayerId: string,
): boolean {
  if (!isTriggerMovementCause(G, cause)) return false;
  const opponentControllerId = getOpponentControllerId(G, cardOwnerPlayerId);
  return Boolean(
    cause?.sourcePlayerId && opponentControllerId && cause.sourcePlayerId === opponentControllerId,
  );
}

function matchesOpponentDepartureCause(
  G: GameState,
  expected: string,
  cause: ZoneChangeCause | undefined,
  playerId: string,
): boolean {
  const isOpponent = cause
    ? isOpponentMovementCause(G, cause, playerId)
    : isOpponentAbilityMove(G, playerId, cause);
  if (!isOpponent) return false;

  const sourceCardId = cause?.sourceCardId ?? G.activeResolution?.sourceCardId;
  const sourceCard = sourceCardId ? findCardById(G, sourceCardId) : undefined;
  return matchesSpecificDepartureCause(expected, sourceCard);
}

const OPPONENT_DEPARTURE_CAUSES = new Set([
  'opponentAbility',
  'opponentEffect',
  'opponentCharacter',
  'opponentEvent',
  'opponentTrigger',
]);

function matchesSingleDepartureCause(
  G: GameState,
  expected: string,
  cause: ZoneChangeCause | undefined,
  playerId: string,
): boolean {
  if (expected === 'opponentTrigger') return isOpponentTriggerMovementCause(G, cause, playerId);
  if (expected === 'trigger') return isTriggerMovementCause(G, cause);
  if (expected === 'battle') return cause?.category === 'battle';
  if (expected === 'bpReductionToZero') {
    return cause?.category === 'rule' && cause.kind === 'bpReductionToZero';
  }
  if (OPPONENT_DEPARTURE_CAUSES.has(expected)) {
    return matchesOpponentDepartureCause(G, expected, cause, playerId);
  }
  return false;
}

function matchesDepartureCauses(
  G: GameState,
  action: EffectAction,
  cause: ZoneChangeCause | undefined,
  playerId: string,
): boolean {
  const departureCauses = (action as { departureCauses?: string[] }).departureCauses;
  if (!departureCauses || departureCauses.length === 0) return true;

  return departureCauses.some((expected) =>
    matchesSingleDepartureCause(G, expected, cause, playerId),
  );
}

function getValidLifeReplacementCardIds(
  G: GameState,
  playerId: string,
  sourceCardId: string,
  action: Extract<EffectAction, { type: 'replacementEffect' }>,
): string[] {
  const field = getPlayerField(G, playerId);
  return field.life
    .filter((card) =>
      matchesRestrictions(card, action.replacementRestrictions, {
        G,
        playerId,
        sourceCardId,
        skipProtectionCheck: true,
      }),
    )
    .map((card) => card.gameCardId);
}

function isLifeReplacementAction(
  action: Extract<EffectAction, { type: 'replacementEffect' }>,
): boolean {
  return (
    action.effectType === 'sidelineLifeCardInstead' ||
    (action.replacementRestrictions?.zones as readonly string[] | undefined)?.includes('life') ===
      true
  );
}

function resolveReplacementCardIds(
  G: GameState,
  playerId: string,
  sourceCardId: string,
  action: Extract<EffectAction, { type: 'replacementEffect' }>,
  isLife: boolean,
): string[] {
  if (isLife) {
    return getValidLifeReplacementCardIds(G, playerId, sourceCardId, action);
  }
  return [sourceCardId];
}

function isEligibleSacrificeDestination(
  action: SacrificeReplacementAction,
  toZone?: string,
): boolean {
  if (!toZone) return true;
  if (toZone === 'life' || toZone === 'under') {
    return !!action.replacementCost && (action.departureDestinations ?? []).includes(toZone);
  }
  if (!['sidelined', 'removal', 'hand', 'deck'].includes(toZone)) return false;
  const departureDestinations =
    action.departureDestinations ??
    (action.effectType === 'sidelineLifeCardInstead'
      ? ['sidelined', 'removal', 'hand', 'deck']
      : ['sidelined']);
  return (departureDestinations as readonly string[]).includes(toZone);
}

function getSacrificeMoveReplacementForAbility(
  G: GameState,
  targetCard: CardInstance,
  sacrificeCard: CardInstance,
  ability: CardAbility,
  playerId: string,
  toZone?: string,
  cause?: ZoneChangeCause,
) {
  const action = getSacrificeReplacementAction(ability);
  if (!action || !conditionsMet(G, action, sacrificeCard.gameCardId, playerId)) {
    return undefined;
  }

  if (!isEligibleSacrificeDestination(action, toZone)) {
    return undefined;
  }

  if (
    !matchesRestrictions(targetCard, action.restrictions, {
      G,
      playerId,
      sourceCardId: sacrificeCard.gameCardId,
      skipProtectionCheck: true,
    })
  ) {
    return undefined;
  }

  if (!matchesDepartureCauses(G, action, cause, playerId)) {
    return undefined;
  }

  const replacementCost = action.replacementCost;
  const isLifeReplacement = isLifeReplacementAction(action);
  const validReplacementCardIds = replacementCost
    ? getDeparturePaymentCardIds(G, targetCard, sacrificeCard, playerId, cause, replacementCost)
    : resolveReplacementCardIds(G, playerId, sacrificeCard.gameCardId, action, isLifeReplacement);

  if (validReplacementCardIds.length === 0) return undefined;

  return {
    sourceCardId: sacrificeCard.gameCardId,
    abilityId: ability.id,
    playerId,
    validReplacementCardIds,
    effectType: isLifeReplacement
      ? ('sidelineLifeCardInstead' as const)
      : ('sidelineHandCardInstead' as const),
    destinationZone: action.destinationZone,
    replacementCost,
  };
}

function getDeparturePaymentCardIds(
  G: GameState,
  targetCard: CardInstance,
  provider: CardInstance,
  playerId: string,
  cause: ZoneChangeCause | undefined,
  cost: DepartureReplacementCost,
): string[] {
  const targetZone = findCardContainer(G, targetCard.gameCardId)?.zone;
  if (
    (targetZone !== 'frontLine' && targetZone !== 'energyLine') ||
    cause?.category !== 'ability' ||
    !cause.sourcePlayerId ||
    cause.sourcePlayerId !== getOpponentControllerId(G, playerId) ||
    !canAffordCost(G, cost, provider.gameCardId, playerId)
  ) {
    return [];
  }
  return getPlayerField(G, playerId).hand.map((card) => card.gameCardId);
}

function fieldAllowsOwnAbilityReplacement(G: GameState, field: Field): boolean {
  const cards = [...field.frontLine, ...field.energyLine].filter(Boolean);
  return cards.some((card) =>
    getAllAbilities(card, G).some(
      (ability) =>
        !isPassiveAbilitySuppressed(G, card, ability) &&
        ability.actions.some(
          (action) =>
            action.type === 'replacementEffect' &&
            (action.effectType === 'sacrificeInstead' ||
              action.effectType === 'sidelineLifeCardInstead') &&
            'allowOwnAbility' in action &&
            action.allowOwnAbility === true,
        ),
    ),
  );
}

function findSacrificeMoveReplacement(
  G: GameState,
  targetCard: CardInstance,
  source: { playerId: string; zone: string },
  toZone: string,
  cause: ZoneChangeCause | undefined,
  turnPlayerId: string | undefined,
  bypassReplacementSourceIds: string[],
) {
  const playerField = getPlayerField(G, source.playerId);
  const allowsOwnAbility = fieldAllowsOwnAbilityReplacement(G, playerField);

  if (
    !canSearchSacrificeMoveReplacement(
      G,
      playerField,
      toZone,
      cause,
      source.playerId,
      allowsOwnAbility,
    )
  )
    return undefined;

  const allFieldCards = [...playerField.frontLine, ...playerField.energyLine];

  for (const sacrificeCard of allFieldCards) {
    if (!canUseSacrificeReplacementSource(G, sacrificeCard, targetCard, bypassReplacementSourceIds))
      continue;

    const abilities = getAllAbilities(sacrificeCard, G);
    for (const ability of abilities) {
      if (!canUseMoveReplacementAbility(G, sacrificeCard, ability, source, turnPlayerId)) continue;

      const replacement = getSacrificeMoveReplacementForAbility(
        G,
        targetCard,
        sacrificeCard,
        ability,
        source.playerId,
        toZone,
        cause,
      );
      if (replacement) return replacement;
    }
  }

  return undefined;
}

function canUseSacrificeReplacementSource(
  G: GameState,
  sacrificeCard: CardInstance,
  targetCard: CardInstance,
  bypassReplacementSourceIds: string[],
): boolean {
  if (sacrificeCard.gameCardId === targetCard.gameCardId) return false;
  if (isCardAbilitiesSuppressed(sacrificeCard, G)) return false;
  return !bypassReplacementSourceIds.includes(sacrificeCard.gameCardId);
}

function canSearchFieldDeparture(
  sourceZone: string,
  toZone: string,
  cardId: string,
  bypassReplacementSourceIds: string[],
): boolean {
  return (
    !bypassReplacementSourceIds.includes(cardId) &&
    (sourceZone === 'frontLine' || sourceZone === 'energyLine') &&
    ['sidelined', 'removal', 'hand', 'deck', 'life', 'under'].includes(toZone)
  );
}

function findLegacySelfMoveReplacement(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  canSearchLegacyReplacement: boolean,
  toZone: string,
  triggerContext?: TriggerContext,
) {
  if (!canSearchLegacyReplacement) return undefined;
  return (
    getMoveReplacementForAbility(G, card, ability, playerId, toZone, triggerContext) ??
    (toZone === 'sidelined'
      ? getSidelineOtherReplacementForAbility(G, card, ability, playerId, triggerContext)
      : undefined)
  );
}

function findRaidTopSelfMoveReplacement(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  source: { zone: string },
  toZone: string,
  cause: ZoneChangeCause | undefined,
  canSearchRaidTopReplacement: boolean,
) {
  if (!canSearchRaidTopReplacement) return undefined;
  return (
    getSidelineRaidTopReplacement(G, card, ability, playerId, toZone, cause) ??
    getRaidTopSidelineReplacementForAbility(G, card, ability, playerId, source, toZone, cause)
  );
}

function getSidelineRaidTopReplacement(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  toZone: string,
  cause: ZoneChangeCause | undefined,
): PendingMoveReplacement['replacement'] | undefined {
  if (toZone !== 'sidelined') return undefined;
  if (cause?.category !== 'battle' && !isInterruptibleSidelineMove(toZone, cause)) return undefined;
  const baseCardId = card.raidedCard;
  if (!baseCardId || !canMoveRaidTopOnlyToSideline(G, card.gameCardId, baseCardId))
    return undefined;
  if (
    !ability.actions.some(
      (action) =>
        action.type === 'replacementEffect' && action.effectType === 'sidelineRaidTopInstead',
    )
  )
    return undefined;

  return {
    sourceCardId: card.gameCardId,
    abilityId: ability.id,
    playerId,
    validReplacementCardIds: [card.gameCardId],
    effectType: 'sidelineRaidTopInstead',
    directRaidBaseCardId: baseCardId,
  };
}

interface SelfMoveSearchFlags {
  canSearchLegacy: boolean;
  canSearchFieldDeparture: boolean;
  canSearchUnderCard: boolean;
}

// Only interrupt a move with a resumable action or battle. Payments are synchronous.
function canInterruptDeparture(G: GameState, cause?: ZoneChangeCause): boolean {
  if (cause?.category === 'cost') return false;
  if (cause?.category === 'battle') return !!getAttacker(G);
  return !!G.activeResolution;
}

function optionalRemovalReplacement(
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  toZone: string,
): PendingMoveReplacement['replacement'] | undefined {
  if (
    ability.timing !== 'continuous' ||
    ability.departureReplacement?.destinationZone !== 'removal' ||
    ability.departureReplacement.allySideline ||
    toZone === 'removal'
  )
    return undefined;
  return {
    sourceCardId: card.gameCardId,
    abilityId: ability.id,
    playerId,
    validReplacementCardIds: [card.gameCardId],
    effectType: 'removeSelfInstead',
    destinationZone: 'removal',
  };
}

function matchesAllyDeparture(
  G: GameState,
  card: CardInstance,
  provider: CardInstance,
  ability: CardAbility,
  source: { playerId: string; zone: string },
  context: TriggerContext,
): boolean {
  const rule = ability.departureReplacement;
  if (ability.timing !== 'continuous' || rule?.destinationZone !== 'removal' || !rule.allySideline)
    return false;
  const { affinity, excludeName } = rule.allySideline;
  return (
    // A provider's zoneCheck must use its own line, never the departing ally's.
    canUseMoveReplacementAbility(G, provider, ability, source, context.turnPlayerId, {
      ...context,
      previousZone: undefined,
      previousPlayerId: undefined,
    }) &&
    matchesRestrictions(
      card,
      { affinity, excludeName },
      {
        G,
        playerId: source.playerId,
        sourceCardId: provider.gameCardId,
        skipProtectionCheck: true,
      },
    )
  );
}

export function findAllySidelineOffer(
  G: GameState,
  card: CardInstance,
  source: { playerId: string; zone: string },
  context: TriggerContext,
  bypass: string[] = [],
): PendingMoveReplacement['replacement'] | undefined {
  if (resolveCardDefinition(card).type !== 'character' || !['frontLine', 'energyLine'].includes(source.zone)) return;
  const field = getPlayerField(G, source.playerId);
  for (const provider of [...field.frontLine, ...field.energyLine]) {
    if (!provider || !canUseSacrificeReplacementSource(G, provider, card, bypass)) continue;
    const ability = getAllAbilities(provider, G).find((a) =>
      matchesAllyDeparture(G, card, provider, a, source, context),
    );
    if (!ability) continue;
    return buildAllyOffer(G, card, provider, source.playerId, ability.id);
  }
}

function buildAllyOffer(
  G: GameState,
  card: CardInstance,
  provider: CardInstance,
  playerId: string,
  abilityId: string,
): PendingMoveReplacement['replacement'] | undefined {
  const base = getLiveRaidBase(G, card.gameCardId);
  if (
    card.isRaided &&
    (!base?.gameCardId || base.visibility === 'private' || base.visibility === 'hidden')
  )
    return;
  return {
    sourceCardId: provider.gameCardId,
    abilityId,
    playerId,
    validReplacementCardIds: [card.gameCardId],
    effectType: 'removeSelfInstead',
    destinationZone: 'removal',
    directRaidBaseCardId: base?.gameCardId,
  };
}

/** A line-limit rule may redirect to the sideline before the optional departure choice. */
export function getLineOverflowOffer(G: GameState, cardId: string) {
  const pending = G.pendingPlayCard;
  if (!pending?.targetZone) return;
  const { playerId, targetZone: zone } = pending;
  const card = getPlayerField(G, playerId)[zone].find((entry) => entry.gameCardId === cardId);
  if (!card) return;
  const overflow = resolveCardDefinition(card).limitOverflowDestination;
  if (
    !overflow ||
    isCardAbilitiesSuppressed(card, G) ||
    isCardBaseSuppressed(card, G)
  )
    return;
  const source = { playerId, zone };
  const context = createSelfMoveTriggerContext(
    source,
    overflow,
    { category: 'rule' },
    getTurnPlayerId(G),
  );
  for (const ability of getAllAbilities(card, G)) {
    const offer = optionalRemovalReplacement(
      card,
      ability,
      playerId,
      overflow,
    );
    if (
      offer &&
      canUseMoveReplacementAbility(G, card, ability, source, context.turnPlayerId, context)
    )
      return offer;
  }
  return findAllySidelineOffer(G, card, source, context);
}

export function offerLineOverflowReplacement(
  G: GameState,
  cardId: string,
  acceptedRemoval?: boolean,
): ResolutionResult | undefined {
  if (acceptedRemoval !== undefined) return;
  const placement = G.pendingPlayCard;
  if (!placement || G.activeResolution?.pendingMoveReplacement) return;
  const replacement = getLineOverflowOffer(G, cardId);
  if (!replacement) return;
  const lineOverflow = {
    createdResolution: !G.activeResolution,
    previousDecision: G.activeResolution?.resolutionDecision,
    incomingCardId: placement.cardId,
  };
  const active: NonNullable<GameState['activeResolution']> = (G.activeResolution ??= {
    playerId: placement.playerId,
  });
  active.resolutionDecision = createResolutionDecision();
  active.pendingMoveReplacement = {
    originalMove: { cardId, toZone: 'sidelined', cause: { category: 'rule' } },
    replacement,
    lineOverflow,
  };
  return createMoveReplacementWait(placement.playerId);
}

function isOpponentAbility(G: GameState, ownerId: string, cause?: ZoneChangeCause) {
  return (
    cause?.category === 'ability' &&
    !!cause.sourcePlayerId &&
    cause.sourcePlayerId === getOpponentControllerId(G, ownerId)
  );
}

function findEnergyReplacement(
  G: GameState,
  cardId: string,
  cause: ZoneChangeCause | undefined,
): PendingMoveReplacement['replacement'] | undefined {
  const source = findCardContainer(G, cardId);
  if (source?.zone !== 'frontLine' || !isOpponentAbility(G, source.playerId, cause)) return;
  const card = findCardById(G, cardId);
  if (!card || isCardAbilitiesSuppressed(card, G)) return;
  const ability = getAllAbilities(card, G).find(
    (a) =>
      a.actions.some(
        (action) =>
          action.type === 'replacementEffect' && action.effectType === 'moveToEnergyInstead',
      ) &&
      canUseMoveReplacementAbility(
        G,
        card,
        a,
        source,
        getTurnPlayerId(G, G.activeResolution?.context),
      ),
  );
  if (!ability || !canMoveAutomaticLineSource(G, source.playerId, cardId)) return;
  return {
    effectType: 'moveToEnergyInstead',
    playerId: source.playerId,
    sourceCardId: cardId,
    abilityId: ability.id,
    validReplacementCardIds: [cardId],
    destinationZone: 'energyLine',
  };
}

function captureBpTargetLocations(G: GameState, ids: string[]) {
  const locations: Record<string, { playerId: string; zone: string }> = {};
  for (const id of ids) {
    const location = findCardContainer(G, id);
    if (location) locations[id] = { playerId: location.playerId, zone: location.zone };
  }
  return locations;
}

export function offerBpReplacement(
  G: GameState,
  cardId: string,
  change: NonNullable<PendingMoveReplacement['bpChange']>,
  ctx?: ResolverContext,
) {
  const active = G.activeResolution;
  if (!active || active.pendingMoveReplacement) return;
  const cause: ZoneChangeCause = {
    category: 'ability',
    sourcePlayerId: change.playerId,
    sourceCardId: change.sourceCardId,
  };
  const replacement = findEnergyReplacement(G, cardId, cause);
  if (!replacement) return;
  setPendingMoveReplacement(
    G,
    cardId,
    'energyLine',
    replacement,
    change.sourceCardId,
    cause,
    ctx,
    undefined,
    false,
    replacement,
    [],
    undefined,
  );
  // The original operation is a BP change. A decline never replays a zone change.
  const pending = G.activeResolution?.pendingMoveReplacement;
  if (pending) {
    change.targetLocations ??= captureBpTargetLocations(G, change.targetIds);
    pending.bpChange = change;
  }
  return createMoveReplacementWait(replacement.playerId);
}

function blindDeckReplacement(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  toZone: string,
  cause?: ZoneChangeCause,
): PendingMoveReplacement['replacement'] | undefined {
  if (
    toZone !== 'sidelined' ||
    cause?.category !== 'ability' ||
    !cause.sourcePlayerId ||
    cause.sourcePlayerId !== getOpponentControllerId(G, playerId)
  )
    return;
  const action = ability.actions.find(
    (a) => a.type === 'replacementEffect' && a.effectType === 'placeTopDeckUnderInstead',
  );
  if (
    !action ||
    !getPlayerField(G, playerId).deck.length ||
    !conditionsMet(G, action, card.gameCardId, playerId)
  )
    return;
  // Only the public host is selectable. The deck top is read on commitment.
  return {
    effectType: 'placeTopDeckUnderInstead',
    playerId,
    sourceCardId: card.gameCardId,
    abilityId: ability.id,
    validReplacementCardIds: [card.gameCardId],
  };
}

function findSelfMoveReplacementForAbility(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  source: { playerId: string; zone: string },
  toZone: string,
  cause: ZoneChangeCause | undefined,
  flags: SelfMoveSearchFlags,
  triggerContext?: TriggerContext,
): PendingMoveReplacement['replacement'] | undefined {
  if (flags.canSearchFieldDeparture && canInterruptDeparture(G, cause)) {
    const redirect = optionalRemovalReplacement(card, ability, source.playerId, toZone);
    if (redirect) return redirect;
    const blind = blindDeckReplacement(G, card, ability, source.playerId, toZone, cause);
    if (blind) return blind;
  }
  return (
    findUnderCardSelfMoveReplacement(
      G,
      card,
      ability,
      source.playerId,
      source,
      toZone,
      cause,
      flags.canSearchUnderCard,
    ) ??
    findLegacySelfMoveReplacement(
      G,
      card,
      ability,
      source.playerId,
      flags.canSearchLegacy,
      toZone,
      triggerContext,
    ) ??
    findRaidTopSelfMoveReplacement(
      G,
      card,
      ability,
      source.playerId,
      source,
      toZone,
      cause,
      flags.canSearchFieldDeparture,
    )
  );
}

function getSelfMoveSearchFlags(
  sourceZone: string,
  toZone: string,
  cardId: string,
  cause: ZoneChangeCause | undefined,
  bypassReplacementSourceIds: string[],
): SelfMoveSearchFlags {
  return {
    canSearchLegacy: canSearchMoveReplacement(
      toZone,
      cause,
      sourceZone,
      cardId,
      bypassReplacementSourceIds,
    ),
    canSearchFieldDeparture: canSearchFieldDeparture(
      sourceZone,
      toZone,
      cardId,
      bypassReplacementSourceIds,
    ),
    canSearchUnderCard: canSearchUnderCardMoveReplacement(
      sourceZone,
      toZone,
      cardId,
      bypassReplacementSourceIds,
    ),
  };
}

function canSearchAnySelfMoveReplacement(
  G: GameState,
  card: CardInstance,
  flags: SelfMoveSearchFlags,
): boolean {
  if (isCardAbilitiesSuppressed(card, G)) return false;
  return flags.canSearchLegacy || flags.canSearchFieldDeparture || flags.canSearchUnderCard;
}

function createSelfMoveTriggerContext(
  source: { playerId: string; zone: string },
  toZone: string,
  cause: ZoneChangeCause | undefined,
  turnPlayerId?: string,
): TriggerContext {
  return {
    playerId: source.playerId,
    turnPlayerId,
    destinationZone: toZone,
    previousZone: source.zone,
    previousPlayerId: source.playerId,
    causeCardId: cause?.sourceCardId,
    zoneChangeCause: cause,
  };
}

function findSelfMoveReplacement(
  G: GameState,
  card: CardInstance,
  source: { playerId: string; zone: string },
  toZone: string,
  cause: ZoneChangeCause | undefined,
  turnPlayerId: string | undefined,
  bypassReplacementSourceIds: string[],
) {
  const flags = getSelfMoveSearchFlags(
    source.zone,
    toZone,
    card.gameCardId,
    cause,
    bypassReplacementSourceIds,
  );
  if (!canSearchAnySelfMoveReplacement(G, card, flags)) {
    return undefined;
  }

  if (flags.canSearchFieldDeparture && canInterruptDeparture(G, cause)) {
    const energy = findEnergyReplacement(G, card.gameCardId, cause);
    if (energy) return energy;
  }
  const abilities = getAllAbilities(card, G);
  const triggerContext = createSelfMoveTriggerContext(source, toZone, cause, turnPlayerId);
  for (const ability of abilities) {
    if (!canUseMoveReplacementAbility(G, card, ability, source, turnPlayerId, triggerContext)) {
      continue;
    }
    const replacement = findSelfMoveReplacementForAbility(
      G,
      card,
      ability,
      source,
      toZone,
      cause,
      flags,
      triggerContext,
    );
    if (replacement) return replacement;
  }

  return undefined;
}

export function findMandatoryRaidTopReturnReplacement(
  G: GameState,
  cardId: string,
  toZone: string,
  source: { playerId: string; zone: string },
  ctx?: ResolverContext,
) {
  if (!canSearchFieldDeparture(source.zone, toZone, cardId, [])) return undefined;
  const card = findCardById(G, cardId);
  if (!card || isCardAbilitiesSuppressed(card, G)) return undefined;

  const turnPlayerId = getTurnPlayerId(G, ctx?.triggerContext);
  const abilities = getAllAbilities(card, G);
  for (const ability of abilities) {
    if (!canUseMoveReplacementAbility(G, card, ability, source, turnPlayerId)) continue;
    const replacement = getRaidTopReturnToHandReplacementForAbility(
      card,
      ability,
      source.playerId,
      source,
      toZone,
    );
    if (replacement) return replacement;
  }
  return undefined;
}

function findMoveReplacement(
  G: GameState,
  cardId: string,
  toZone: string,
  source: { playerId: string; zone: string },
  cause: ZoneChangeCause | undefined,
  turnPlayerId: string | undefined,
  bypassReplacementSourceIds: string[] = [],
): PendingMoveReplacement['replacement'] | undefined {
  const card = findCardById(G, cardId);
  if (!card) return undefined;

  const sidelineReplacement = getSidelineReplacementCandidate(
    G,
    card,
    source,
    toZone,
    cause,
    turnPlayerId,
    bypassReplacementSourceIds,
  );
  if (sidelineReplacement) return sidelineReplacement;

  const selfReplacement = findSelfMoveReplacement(
    G,
    card,
    source,
    toZone,
    cause,
    turnPlayerId,
    bypassReplacementSourceIds,
  );
  if (selfReplacement) return selfReplacement;
  if (toZone === 'sidelined' && canInterruptDeparture(G, cause)) {
    const context = createSelfMoveTriggerContext(source, toZone, cause, turnPlayerId);
    const ally = findAllySidelineOffer(G, card, source, context, bypassReplacementSourceIds);
    if (ally) return ally;
  }

  return findSacrificeMoveReplacement(
    G,
    card,
    source,
    toZone,
    cause,
    turnPlayerId,
    bypassReplacementSourceIds,
  );
}

/** Rebuild an offer's eligibility from live topology and the current provider. */
export function canPayOfferedMovementReplacement(
  G: GameState,
  pending: PendingMoveReplacement,
  cardId: string,
): boolean {
  const { originalMove, replacement } = pending;
  const source = findCardContainer(G, originalMove.cardId);
  if (!source || source.playerId !== replacement.playerId) return false;
  const candidate = pending.bpChange
    ? findEnergyReplacement(G, originalMove.cardId, originalMove.cause)
    : findMoveReplacement(
        G,
        originalMove.cardId,
        originalMove.toZone,
        source,
        originalMove.cause,
        getTurnPlayerId(G, { turnPlayerId: originalMove.turnPlayerId }),
        pending.bypassReplacementSourceIds ?? [],
      );
  return (
    !!candidate &&
    matchesOfferedReplacement(candidate, replacement) &&
    candidate.validReplacementCardIds.includes(cardId)
  );
}

function matchesOfferedReplacement(
  candidate: PendingMoveReplacement['replacement'],
  replacement: PendingMoveReplacement['replacement'],
): boolean {
  return (
    candidate.sourceCardId === replacement.sourceCardId &&
    candidate.abilityId === replacement.abilityId &&
    candidate.effectType === replacement.effectType &&
    candidate.destinationZone === replacement.destinationZone &&
    candidate.directRaidBaseCardId === replacement.directRaidBaseCardId &&
    candidate.replacementCost?.sidelineCount === replacement.replacementCost?.sidelineCount
  );
}

function getCombatRaidTopReplacementContext(
  G: GameState,
  replacement: { effectType: string },
  cardId: string,
  cause: ZoneChangeCause | undefined,
): { attacker: CardInstance; playerId: string } | undefined {
  const isNewSidelineReplacement = isNewSidelineReplacementType(replacement.effectType);
  if (!isBattleReplacementType(replacement.effectType) || cause?.category !== 'battle')
    return undefined;
  const attacker = getAttacker(G);
  const playerId = G.combatState.attackerId;
  if (!attacker || !playerId) return undefined;
  if (isNewSidelineReplacement && attacker.gameCardId === cardId) return undefined;
  return { attacker, playerId };
}

function isNewSidelineReplacementType(effectType: string): boolean {
  return effectType === 'sidelineSourceInstead' || effectType === 'sidelineRaidBaseInstead';
}

function isBattleReplacementType(effectType: string): boolean {
  return (
    effectType === 'removeSelfInstead' ||
    effectType === 'raidTopSidelineInstead' ||
    effectType === 'sidelineRaidTopInstead' ||
    effectType === 'underCardSidelineInstead' ||
    isNewSidelineReplacementType(effectType)
  );
}

function ensureMoveReplacementResolution(
  G: GameState,
  replacement: { playerId: string },
  combat: { playerId: string } | undefined,
): void {
  if (G.activeResolution) return;
  if (!combat) throw new Error('moveCard replacement requires an active resolution');
  G.activeResolution = {
    playerId: replacement.playerId,
    turnPlayerId: combat.playerId,
    resolutionDecision: createResolutionDecision(),
  };
}

function setPendingMoveReplacement(
  G: GameState,
  cardId: string,
  toZone: string,
  source: { playerId: string },
  sourceCardId: string | undefined,
  cause: ZoneChangeCause | undefined,
  ctx: ResolverContext | undefined,
  moveLocation: 'top' | 'bottom' | undefined,
  faceUpTopCard: boolean,
  replacement: NonNullable<ReturnType<typeof findMoveReplacement>>,
  bypassReplacementSourceIds: string[],
  combat: { attacker: CardInstance; playerId: string } | undefined,
  moveOptions?: ReplacementOfferOptions,
): void {
  const activeResolution = G.activeResolution;
  if (!activeResolution) throw new Error('moveCard replacement requires an active resolution');
  activeResolution.resolutionDecision = createResolutionDecision();
  activeResolution.pendingMoveReplacement = {
    originalMove: {
      cardId,
      toZone,
      sourceCardId,
      cause,
      moveLocation,
      faceUpTopCard,
      actionIndex: activeResolution.actionIndex,
      turnPlayerId: getTurnPlayerId(G, ctx?.triggerContext),
      privateGroupDestinationId: moveOptions?.privateGroupDestinationId,
    },
    replacement,
    bypassReplacementSourceIds,
    ...(combat
      ? {
          resume: {
            kind: 'combatBattle' as const,
            battleResult: 'win' as const,
            attackerId: combat.attacker.gameCardId,
            blockerId: cardId,
            playerId: combat.playerId,
          },
        }
      : {}),
  };
}

export function prepareMoveReplacement(
  G: GameState,
  cardId: string,
  toZone: string,
  source: { playerId: string; zone: string; container: CardInstance[] },
  sourceCardId: string | undefined,
  cause: ZoneChangeCause | undefined,
  ctx: ResolverContext | undefined,
  moveLocation: 'top' | 'bottom' | undefined,
  faceUpTopCard: boolean,
  moveOptions?: ReplacementOfferOptions,
): ResolutionResult | undefined {
  if (shouldSkipReplacementPrompt(G, moveOptions)) return undefined;
  const bypassReplacementSourceIds =
    G.activeResolution?.pendingMoveReplacement?.bypassReplacementSourceIds ?? [];
  const replacement = findMoveReplacement(
    G,
    cardId,
    toZone,
    source,
    cause,
    getTurnPlayerId(G, ctx?.triggerContext),
    bypassReplacementSourceIds,
  );
  if (!replacement) return undefined;

  if (replacementDestinationIsProhibited(G, source, cardId, replacement)) {
    return undefined;
  }

  const combat = getCombatRaidTopReplacementContext(G, replacement, cardId, cause);
  ensureMoveReplacementResolution(G, replacement, combat);
  setPendingMoveReplacement(
    G,
    cardId,
    toZone,
    source,
    sourceCardId,
    cause,
    ctx,
    moveLocation,
    faceUpTopCard,
    replacement,
    bypassReplacementSourceIds,
    combat,
    moveOptions,
  );

  return createMoveReplacementWait(replacement.playerId);
}

function createMoveReplacementWait(playerId: string): ResolutionResult {
  return { status: 'WAITING_FOR_INPUT', stage: 'pickMoveReplacement', playerId };
}

function shouldSkipReplacementPrompt(G: GameState, moveOptions?: ReplacementOfferOptions): boolean {
  return (
    moveOptions?.replacementPayment === true ||
    G.activeResolution?.pendingMoveReplacement?.phase === 'paying'
  );
}

function replacementDestinationIsProhibited(
  G: GameState,
  source: { playerId: string; container: CardInstance[] },
  cardId: string,
  replacement: object,
): boolean {
  const card = source.container.find((candidate) => candidate?.gameCardId === cardId);
  const destinationZone =
    'destinationZone' in replacement && typeof replacement.destinationZone === 'string'
      ? replacement.destinationZone
      : undefined;
  return (
    !!card && !!destinationZone && !canEnterFieldZone(G, card, source.playerId, destinationZone)
  );
}

export function canMoveRaidTopOnlyToSideline(
  G: GameState,
  raidTopCardId: string,
  expectedBaseCardId: string,
): boolean {
  const source = findCardContainer(G, raidTopCardId);
  if (!source || (source.zone !== 'frontLine' && source.zone !== 'energyLine')) return false;
  const raidTopIndex = source.container.findIndex((card) => card?.gameCardId === raidTopCardId);
  const raidTop = source.container[raidTopIndex];
  if (
    !raidTop ||
    !raidTop.isRaided ||
    raidTop.raidedCard !== expectedBaseCardId ||
    !raidTop.cardsUnder
  ) {
    return false;
  }

  const baseIndex = raidTop.cardsUnder.findIndex((card) => card.gameCardId === expectedBaseCardId);
  // A direct Raid base is the first card under the current top. Failing closed
  // avoids silently reparenting a malformed stack.
  if (baseIndex !== 0) return false;
  return true;
}

function isOpponentMovementCause(
  G: GameState,
  cause: ZoneChangeCause | undefined,
  cardOwnerPlayerId: string,
): boolean {
  return !!(
    (cause?.sourcePlayerId && cause.sourcePlayerId !== cardOwnerPlayerId) ||
    (G.activeResolution?.playerId && G.activeResolution.playerId !== cardOwnerPlayerId) ||
    (cause?.sourceCardId &&
      findCardContainer(G, cause.sourceCardId)?.playerId !== cardOwnerPlayerId)
  );
}

function matchesSpecificDepartureCause(
  expected: string,
  sourceCard: CardInstance | null | undefined,
): boolean {
  if (expected === 'opponentEffect' || expected === 'opponentAbility') return true;
  if (expected === 'opponentCharacter')
    return Boolean(sourceCard && resolveCardDefinition(sourceCard).type === 'character');
  if (expected === 'opponentEvent') return optionalCardDefinition(sourceCard)?.type === 'event';
  return false;
}

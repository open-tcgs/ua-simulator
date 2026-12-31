import { optionalCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardAbility, EffectAction } from '../../../types/actions/publicTypes';
import type { GameState } from '../../../types/gameState/state';
import type { ZoneChangeCause } from '../../../types/primitives/zoneChangeCause';
import type { CardInstance } from '../../atoms/runtimeCard';
import type { ResolverContext } from '../types';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { isCardAbilitiesSuppressed, isCardBaseSuppressed } from '../../selectors/cardRuntime';
import { liveEffectAbilities } from './liveEffectProviders';
import { conditionsMet } from './conditions';
import { getTurnPlayerId } from './getTurnPlayerId';

type DoesNotLeaveAction = Extract<EffectAction, { type: 'replacementEffect' }> & {
  effectType: 'doesNotLeaveInstead' | 'cannotReturnToHand' | 'sidelineAtAttackPhaseEndInstead';
  departureCauses?: string[];
};

function isAvailable(G: GameState, ability: CardAbility, playerId: string): boolean {
  if (ability.oncePerTurn && G.turnHistory.usedAbilities.includes(ability.id)) return false;
  return (
    !ability.namedOPT ||
    !G.turnHistory.usedNamedAbilities.includes(`${playerId}:${ability.namedOPT}`)
  );
}

function isLeavingField(sourceZone: string, toZone: string): boolean {
  return (
    (sourceZone === 'frontLine' || sourceZone === 'energyLine') &&
    !['frontLine', 'energyLine', 'otherLine'].includes(toZone)
  );
}

function isOpponentMovement(
  G: GameState,
  cause: ZoneChangeCause | undefined,
  ownerId: string,
): boolean {
  return !!(
    (cause?.sourcePlayerId && cause.sourcePlayerId !== ownerId) ||
    (G.activeResolution?.playerId && G.activeResolution.playerId !== ownerId) ||
    (cause?.sourceCardId && findCardContainer(G, cause.sourceCardId)?.playerId !== ownerId)
  );
}

function isTriggerMovement(G: GameState, cause: ZoneChangeCause | undefined): boolean {
  return (
    !!cause &&
    cause.category === 'ability' &&
    cause.timing === 'onTrigger' &&
    !!cause.sourceAbilityId &&
    cause.sourceAbilityId === G.activeResolution?.ability?.id
  );
}

function isOpponentTriggerMovement(
  G: GameState,
  cause: ZoneChangeCause | undefined,
  ownerId: string,
): boolean {
  const opponentId =
    G.playerId === ownerId ? G.playerTwoId : G.playerTwoId === ownerId ? G.playerId : undefined;
  return isTriggerMovement(G, cause) && cause?.sourcePlayerId === opponentId;
}

function matchesSpecificCause(
  expected: string,
  sourceCard: CardInstance | null | undefined,
): boolean {
  if (expected === 'opponentEffect' || expected === 'opponentAbility') return true;
  if (expected === 'opponentCharacter') return optionalCardDefinition(sourceCard)?.type === 'character';
  if (expected === 'opponentEvent') return optionalCardDefinition(sourceCard)?.type === 'event';
  return false;
}

function matchesCause(
  G: GameState,
  action: DoesNotLeaveAction,
  cause: ZoneChangeCause | undefined,
  ownerId: string,
): boolean {
  if (!cause || cause.category !== 'ability') return false;
  const departureCauses = action.departureCauses;
  if (!departureCauses?.length) return isOpponentMovement(G, cause, ownerId);
  const sourceCard = cause.sourceCardId ? findCardById(G, cause.sourceCardId) : undefined;
  return departureCauses.some((expected) => {
    if (expected === 'ability') return true;
    if (expected === 'opponentTrigger') return isOpponentTriggerMovement(G, cause, ownerId);
    if (!isOpponentMovement(G, cause, ownerId)) return false;
    return matchesSpecificCause(expected, sourceCard);
  });
}

function isDeparturePrevention(action: EffectAction): action is DoesNotLeaveAction {
  return (
    action.type === 'replacementEffect' &&
    (action.effectType === 'doesNotLeaveInstead' ||
      action.effectType === 'cannotReturnToHand' ||
      action.effectType === 'sidelineAtAttackPhaseEndInstead')
  );
}

function matchesDeparture(
  G: GameState,
  action: DoesNotLeaveAction,
  toZone: string,
  cause: ZoneChangeCause | undefined,
  ownerId: string,
): boolean {
  if (action.effectType === 'cannotReturnToHand') return toZone === 'hand';
  if (action.effectType === 'sidelineAtAttackPhaseEndInstead') {
    return (
      toZone === 'sidelined' &&
      cause?.category === 'ability' &&
      cause.kind !== 'bpReductionToZero' &&
      !!cause.sourcePlayerId &&
      cause.sourcePlayerId !== ownerId
    );
  }
  return matchesCause(G, action, cause, ownerId);
}

type DeparturePrevention = { ability: CardAbility; effectType: DoesNotLeaveAction['effectType'] };

function findEligibleAbility(
  G: GameState,
  card: CardInstance,
  source: { playerId: string },
  toZone: string,
  turnPlayerId: string | undefined,
  cause: ZoneChangeCause | undefined,
  options: { ctx?: ResolverContext; effectType?: DoesNotLeaveAction['effectType'] },
): DeparturePrevention | undefined {
  const { ctx, effectType } = options;
  const { playerId } = source;
  const scope = { ...ctx?.triggerContext, playerId, turnPlayerId };
  const abilities = liveEffectAbilities(G, card, scope, {
    route: 'crossCard',
    conditionContext: scope,
    selectAbility: (ability) =>
      ability.actions.some(isDeparturePrevention) && isAvailable(G, ability, playerId),
  });
  for (const ability of abilities) {
    const action = ability.actions
      .filter(isDeparturePrevention)
      .find(
        (candidate) =>
          (!effectType || candidate.effectType === effectType) &&
          matchesDeparture(G, candidate, toZone, cause, playerId) &&
          (candidate.effectType === 'doesNotLeaveInstead' ||
            conditionsMet(G, candidate, card.gameCardId, playerId, scope)),
      );
    if (action) return { ability, effectType: action.effectType };
  }
  return undefined;
}

function canSearchDoesNotLeave(
  G: GameState,
  card: CardInstance,
  sourceZone: string,
  toZone: string,
): boolean {
  return (
    isLeavingField(sourceZone, toZone) &&
    !isCardAbilitiesSuppressed(card, G) &&
    !isCardBaseSuppressed(card, G)
  );
}

/** Pure preview of the native mandatory does-not-leave prevention. */
export function findDoesNotLeaveReplacement(
  G: GameState,
  card: CardInstance,
  source: { playerId: string; zone: string },
  toZone: string,
  cause: ZoneChangeCause | undefined,
  ctx?: ResolverContext,
  effectType?: DoesNotLeaveAction['effectType'],
): DeparturePrevention | undefined {
  if (!canSearchDoesNotLeave(G, card, source.zone, toZone)) return undefined;
  const turnPlayerId =
    getTurnPlayerId(G, ctx?.triggerContext) ??
    G.activeResolution?.turnPlayerId ??
    G.combatState?.attackerId ??
    G.activeResolution?.playerId;
  return findEligibleAbility(G, card, source, toZone, turnPlayerId, cause, { ctx, effectType });
}

export function findDoesNotLeaveSourceCard(
  G: GameState,
  cardId: string,
  source: { playerId: string; zone: string },
  toZone: string,
  cause: ZoneChangeCause | undefined,
  ctx?: ResolverContext,
): DeparturePrevention | undefined {
  const card = findCardById(G, cardId);
  return card ? findDoesNotLeaveReplacement(G, card, source, toZone, cause, ctx) : undefined;
}

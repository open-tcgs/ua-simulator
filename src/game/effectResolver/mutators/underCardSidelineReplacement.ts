import {
  CardAbility,
  EffectAction,
  GameState,
  PendingMoveReplacement,
  ZoneChangeCause,
} from '@core-types';
import { CardInstance } from '../../atoms/runtimeCard';
import { conditionsMet } from '../queries/conditions';

export type UnderCardSidelineReplacementAction = Extract<
  EffectAction,
  { type: 'replacementEffect'; effectType: 'underCardSidelineInstead' }
>;

export function getUnderCardSidelineReplacementAction(
  ability: CardAbility,
): UnderCardSidelineReplacementAction | undefined {
  return ability.actions.find(
    (action): action is UnderCardSidelineReplacementAction =>
      action.type === 'replacementEffect' && action.effectType === 'underCardSidelineInstead',
  );
}

export function canSearchUnderCardMoveReplacement(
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

export function getValidUnderCardReplacementCardIds(card: CardInstance): string[] {
  return (card.cardsUnder ?? []).filter((c) => c.visibility === 'private').map((c) => c.gameCardId);
}

function isOpponentAbilityDeparture(
  G: GameState,
  playerId: string,
  cause: ZoneChangeCause | undefined,
): boolean {
  if (cause?.category !== 'ability' || !cause.sourcePlayerId) return false;
  const primaryPlayerId = G.playerId ?? '0';
  const secondaryPlayerId = G.playerTwoId ?? '1';
  if (playerId !== primaryPlayerId && playerId !== secondaryPlayerId) return false;
  const opponentPlayerId = playerId === primaryPlayerId ? secondaryPlayerId : primaryPlayerId;
  return cause.sourcePlayerId === opponentPlayerId;
}

function matchesUnderCardDepartureCause(
  G: GameState,
  action: UnderCardSidelineReplacementAction,
  playerId: string,
  cause: ZoneChangeCause | undefined,
): boolean {
  if (!action.departureCauses) return true;
  if (!isOpponentAbilityDeparture(G, playerId, cause)) return false;
  return action.departureCauses.some(
    (departureCause) =>
      departureCause === 'opponentAbility' ||
      (departureCause === 'opponentTrigger' &&
        cause?.timing === 'onTrigger' &&
        !!cause.sourceAbilityId &&
        cause.sourceAbilityId === G.activeResolution?.ability?.id),
  );
}

export function getUnderCardSidelineReplacementForAbility(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  source: { zone: string },
  toZone: string,
  cause?: ZoneChangeCause,
): PendingMoveReplacement['replacement'] | undefined {
  const action = getUnderCardSidelineReplacementAction(ability);
  if (!action || !conditionsMet(G, action, card.gameCardId, playerId)) return undefined;
  if (!canSearchUnderCardMoveReplacement(source.zone, toZone, card.gameCardId, []))
    return undefined;
  if (!matchesUnderCardDepartureCause(G, action, playerId, cause)) return undefined;
  if (action.departureDestinations && !action.departureDestinations.some((zone) => zone === toZone))
    return undefined;

  const validReplacementCardIds = getValidUnderCardReplacementCardIds(card);
  if (validReplacementCardIds.length === 0) return undefined;

  return {
    sourceCardId: card.gameCardId,
    abilityId: ability.id,
    playerId,
    validReplacementCardIds,
    effectType: 'underCardSidelineInstead',
    destinationZone: action.destinationZone ?? 'sidelined',
  };
}

export function findUnderCardSelfMoveReplacement(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  source: { zone: string },
  toZone: string,
  cause: ZoneChangeCause | undefined,
  canSearchUnderCardReplacement: boolean,
): PendingMoveReplacement['replacement'] | undefined {
  if (!canSearchUnderCardReplacement) return undefined;
  return getUnderCardSidelineReplacementForAbility(
    G,
    card,
    ability,
    playerId,
    source,
    toZone,
    cause,
  );
}

import { CardInstance, CardRestrictions, GameState } from '@core-types';
import { getGameCardId } from '../../../../selectors/cardRuntime';
import { wasChosenByAbilityThisTurn } from '../../abilityTargetChoiceHistory';
import { getAttacker } from '../../getAttacker';
import { logMatchFail } from '../matchLogger';
import { checkCardMatch } from '../pipeline';

export function checkHistoryRestrictions(
  card: CardInstance,
  restrictions: CardRestrictions,
  context: { G?: GameState; playerId?: string },
): boolean {
  if (!checkAttackHistory(card, restrictions, context.G)) return false;
  if (!checkPlayedThisTurn(card, restrictions, context.G, context.playerId)) return false;
  if (!checkRestedThisTurn(card, restrictions, context)) return false;
  return checkMovedThisTurn(card, restrictions, context.G);
}

function checkMovedThisTurn(card: CardInstance, restrictions: CardRestrictions, G?: GameState) {
  const movement = restrictions.movedThisTurn;
  if (!movement) return true;

  const cardId = getGameCardId(card);
  // The public manual line move records a rule cause while the engine is in main.
  return (
    G?.turnHistory.events.some(
      (event) =>
        event.type === 'movedToZone' &&
        event.cardId === cardId &&
        (!movement.excludePhase ||
          (event.phase !== 'movement' && event.zoneChangeCause?.category !== 'rule')) &&
        ((event.from === 'frontLine' && event.to === 'energyLine') ||
          (event.from === 'energyLine' && event.to === 'frontLine')),
    ) ?? false
  );
}

export function checkCombatRestrictions(
  card: CardInstance,
  restrictions: CardRestrictions,
  G?: GameState,
): boolean {
  if (restrictions.currentAttacker === undefined) return true;

  const currentAttacker = G ? getAttacker(G) : null;
  const isCurrentAttacker =
    !!currentAttacker && getGameCardId(currentAttacker) === getGameCardId(card);

  if (restrictions.currentAttacker !== isCurrentAttacker) {
    logMatchFail(card, `currentAttacker (expected ${restrictions.currentAttacker})`);
    return false;
  }

  return true;
}

export function checkAttackHistory(
  card: CardInstance,
  r: CardRestrictions,
  G?: GameState,
): boolean {
  if (r.hasAttackedThisTurn === undefined || !G) return true;
  const attackCount = G.turnHistory.attackCount[getGameCardId(card)] ?? 0;
  const hasAttacked = attackCount > 0;
  if (r.hasAttackedThisTurn !== hasAttacked) {
    logMatchFail(card, `hasAttackedThisTurn (expected ${r.hasAttackedThisTurn})`);
    return false;
  }
  return true;
}

export function checkPlayedThisTurn(
  card: CardInstance,
  r: CardRestrictions,
  G?: GameState,
  playerId?: string,
): boolean {
  if (r.onlyTurnPlayed === undefined || !G) return true;

  const cardId = getGameCardId(card);
  const wasPlayed = G.turnHistory.events.some(
    (event) =>
      event.type === 'playedCard' &&
      event.cardId === cardId &&
      (playerId === undefined || event.playerId === playerId),
  );

  if (wasPlayed !== r.onlyTurnPlayed) {
    logMatchFail(card, `onlyTurnPlayed (expected ${r.onlyTurnPlayed}, got ${wasPlayed})`);
    return false;
  }

  return true;
}

export function checkRestedThisTurn(
  card: CardInstance,
  r: CardRestrictions,
  context: { G?: GameState; playerId?: string },
): boolean {
  const restriction = r.restedThisTurn;
  if (restriction === undefined) return true;

  if (typeof restriction === 'boolean') {
    if (!context.G) return true;
    const hasBeenRested = context.G.turnHistory.events.some(
      (event) => event.type === 'cardRested' && event.cardId === getGameCardId(card),
    );
    return hasBeenRested === restriction;
  }

  const { G, playerId } = context;
  if (!G || !playerId) return false;

  return G.turnHistory.events.some((event) => {
    if (event.type !== 'cardRested' || event.cardId !== getGameCardId(card)) return false;
    const cause = event.zoneChangeCause;
    if (!cause?.sourcePlayerId) return false;
    const category = cause.category ?? event.reason;
    if (category !== 'ability' && (category !== 'cost' || restriction.cause === 'ability'))
      return false;

    return restriction.sourceOwner === 'self'
      ? cause.sourcePlayerId === playerId
      : cause.sourcePlayerId !== playerId;
  });
}

export function checkChosenByAbilityThisTurn(
  card: CardInstance,
  r: CardRestrictions,
  context: { G?: GameState; playerId?: string },
): boolean {
  if (!r.chosenByAbilityThisTurn) return true;
  if (!context.G || !context.playerId) return true;

  const expected = r.chosenByAbilityThisTurn.expected ?? true;
  const wasChosen = wasChosenByAbilityThisTurn(
    context.G,
    getGameCardId(card),
    context.playerId,
    r.chosenByAbilityThisTurn,
    ({ sourceCard }) =>
      checkCardMatch(sourceCard, r.chosenByAbilityThisTurn?.sourceRestrictions, {
        G: context.G,
        playerId: context.playerId,
      }),
    'priorActions',
  );

  if (wasChosen !== expected) {
    logMatchFail(card, `chosenByAbilityThisTurn (expected ${expected}, got ${wasChosen})`);
    return false;
  }

  return true;
}

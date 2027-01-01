import { underCardMovementEventHandler } from './underCardMovementEvent';
import { revealEventHandler } from './revealEvent';
import { triggerPhaseHandler } from './triggerPhase';
import { CardCondition } from '@core-types';
import { ConditionBranch, ConditionHandler, SourceMarkerCondition, TurnCondition } from './types';
import { sidelineCountHandler } from './sidelineCount';
import { removalCountHandler } from './removalCount';
import { cardExistsHandler } from './cardExists';
import { allCardsMatchHandler } from './allCardsMatch';
import { historyCheckHandler } from './historyCheck';
import { zoneCheckHandler } from './zoneCheck';
import { attackCountHandler } from './attackCount';
import { isRaidedHandler } from './isRaided';
import { directRaidBaseRestrictionHandler } from './directRaidBaseRestriction';
import { restCheckHandler } from './restCheck';
import { battleResultHandler } from './battleResult';
import { cardsUnderCountHandler } from './cardsUnderCount';
import { directReturnedRaidBaseRestrictionHandler } from './directReturnedRaidBaseRestriction';
import { aggregateCountHandler } from './aggregateCount';
import { lifeCountHandler } from './lifeCount';
import { zoneCountHandler } from './zoneCount';
import { energyCheckHandler } from './energyCheck';
import { triggerReasonHandler } from './triggerReason';
import { zoneChangeCauseHandler } from './zoneChangeCause';
import { handCountHandler } from './handCount';
import { causeRestrictionHandler } from './causeRestriction';
import { alwaysHandler, neverHandler } from './neverAlways';
import { bpMinHandler } from './bpMin';
import { lastMovedCardMatchHandler } from './lastMovedCardMatch';
import { savedResultCardMatchHandler } from './savedResultCardMatch';
import { savedResultCountHandler } from './savedResultCount';
import { revealedEnergyComparisonHandler } from './revealedEnergyComparison';
import { revealedEnergyPatternHandler } from './revealedEnergyPattern';
import { savedResultEnergySumHandler } from './savedResultEnergySum';
import { savedResultZoneAggregateCountHandler } from './savedResultZoneAggregateCount';
import { triggeringCardMatchHandler } from './triggeringCardMatch';
import { triggeringCardIsSourceHandler } from './triggeringCardIsSource';
import { lineMovementEventHandler } from './lineMovementEvent';
import { fieldComparisonHandler } from './fieldComparison';
import { onlyTurnPlayedHandler } from './onlyTurnPlayed';
import { anyOfHandler } from './anyOf';
import { accumulatedValueCheckHandler } from './accumulatedValueCheck';
import { combatPairMatchHandler } from './combatPairMatch';
import { inBattleHandler } from './inBattle';
import { savedScalarComparisonHandler } from './savedScalarComparison';
import { getTurnPlayerId } from '../queries/getTurnPlayerId';

export type ConditionHandlerRegistry = {
  [K in CardCondition['type']]: ConditionHandler<ConditionBranch<K>>;
};

// Handlers for conditions that are handled contextually but need a placeholder here
const sourceMarkerHandler: ConditionHandler<SourceMarkerCondition> = (_G, condition) => {
  return !!condition.type;
};
const duringYourTurnHandler: ConditionHandler<TurnCondition> = (
  G,
  condition,
  _sourceCardId,
  playerId,
  context,
) => {
  const turnPlayerId = getTurnPlayerId(G, context);
  if (!turnPlayerId) return false;
  return turnPlayerId === playerId && !!condition.type;
};
const duringOpponentsTurnHandler: ConditionHandler<TurnCondition> = (
  G,
  condition,
  _sourceCardId,
  playerId,
  context,
) => {
  const turnPlayerId = getTurnPlayerId(G, context);
  if (!turnPlayerId) return false;
  return turnPlayerId !== playerId && !!condition.type;
};
const attackWasBlockedHandler: ConditionHandler<ConditionBranch<'attackWasBlocked'>> = (
  G,
  _condition,
  sourceCardId,
  _playerId,
  context,
) => {
  if (G.combatState.attackType === 'snipe') return false;
  return !!context?.blockerCardId && context.attackerCardId === sourceCardId;
};
/**
 * Legacy alias kept for older card data. `blocked` delegates to
 * `attackWasBlocked`; `notBlocked`, `win` and `loss` delegate to `battleResult`.
 * Any other value fails closed instead of silently passing.
 */
const attackResultHandler: ConditionHandler<ConditionBranch<'attackResult'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
  context,
) => {
  if (condition.value === 'blocked') {
    return attackWasBlockedHandler(
      G,
      { type: 'attackWasBlocked' },
      sourceCardId,
      playerId,
      context,
    );
  }
  if (condition.value === 'notBlocked' || condition.value === 'win' || condition.value === 'loss') {
    return battleResultHandler(
      G,
      { type: 'battleResult', value: condition.value },
      sourceCardId,
      playerId,
      context,
    );
  }
  return false;
};

export const CONDITION_REGISTRY = {
  sidelineCount: sidelineCountHandler,
  removalCount: removalCountHandler,
  cardExists: cardExistsHandler,
  allCardsMatch: allCardsMatchHandler,
  historyCheck: historyCheckHandler,
  zoneCheck: zoneCheckHandler,
  attackCount: attackCountHandler,
  attackResult: attackResultHandler,
  isRaided: isRaidedHandler,
  directRaidBaseRestriction: directRaidBaseRestrictionHandler,
  restCheck: restCheckHandler,
  battleResult: battleResultHandler,
  attackWasBlocked: attackWasBlockedHandler,
  combatPairMatch: combatPairMatchHandler,
  inBattle: inBattleHandler,
  cardsUnderCount: cardsUnderCountHandler,
  directReturnedRaidBaseRestriction: directReturnedRaidBaseRestrictionHandler,
  aggregateCount: aggregateCountHandler,
  lifeCount: lifeCountHandler,
  zoneCount: zoneCountHandler,
  energyCheck: energyCheckHandler,
  triggerReason: triggerReasonHandler,
  zoneChangeCause: zoneChangeCauseHandler,
  handCount: handCountHandler,
  causeRestriction: causeRestrictionHandler,
  never: neverHandler,
  always: alwaysHandler,
  isSource: sourceMarkerHandler,
  isNotSource: sourceMarkerHandler,
  bpMin: bpMinHandler,
  lastMovedCardMatch: lastMovedCardMatchHandler,
  savedResultCardMatch: savedResultCardMatchHandler,
  savedResultCount: savedResultCountHandler,
  revealedEnergyComparison: revealedEnergyComparisonHandler,
  revealedEnergyPattern: revealedEnergyPatternHandler,
  savedResultEnergySum: savedResultEnergySumHandler,
  savedResultZoneAggregateCount: savedResultZoneAggregateCountHandler,
  triggeringCardMatch: triggeringCardMatchHandler,
  triggeringCardIsSource: triggeringCardIsSourceHandler,
  lineMovementEvent: lineMovementEventHandler,
  fieldComparison: fieldComparisonHandler,
  duringYourTurn: duringYourTurnHandler,
  duringOpponentsTurn: duringOpponentsTurnHandler,
  onlyTurnPlayed: onlyTurnPlayedHandler,
  anyOf: anyOfHandler,
  accumulatedValueCheck: accumulatedValueCheckHandler,
  savedScalarComparison: savedScalarComparisonHandler,
  triggerPhase: triggerPhaseHandler,
  revealEvent: revealEventHandler,
  underCardMovementEvent: underCardMovementEventHandler,
} satisfies ConditionHandlerRegistry;

export { evaluateConditions } from './evaluateConditions';

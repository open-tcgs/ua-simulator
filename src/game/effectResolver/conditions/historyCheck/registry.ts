import { characterDealtDamageHandler } from './characterDealtDamage';
import { cardsDrawnThisTurnHandler } from './cardsDrawnThisTurn';
import { previousHandUseHandler } from './previousHandUse';
import { lostBattleThisTurnHandler } from './lostBattleThisTurn';
import { ConditionHandler } from '../types';
import { getSourceLineMovesThisTurn } from '../../queries/getSourceLineMovesThisTurn';
// eslint-disable-next-line no-restricted-imports -- Import the owning Zod type without a forbidden type re-export.
import type { HistoryCheckValue } from '../../../../types/rules/conditions/history/historyCheck';
import {
  noOpponentSidelinedThisTurnHandler,
  noSidelinedThisTurnHandler,
  opponentSidelinedThisTurnHandler,
  sidelinedByCardNameHandler,
  sidelinedByOpponentAbilityHandler,
  sidelinedByThisCardThisTurnHandler,
  sidelinedThisTurnHandler,
  playedThisTurnHandler,
  restedThisTurnHandler,
  paidApCostThisTurnHandler,
  abilityActivatedThisTurnHandler,
  performedExtraDrawThisTurnHandler,
  triggerAbilityActivatedThisTurnHandler,
  chosenByAbilityThisTurnHandler,
  movedToZoneThisTurnHandler,
  movedOutsideMovementPhaseThisTurnHandler,
  abilityPlayedOrRaidedCharacterThisTurnHandler,
  abilityPlayedExactInstanceThisTurnHandler,
  completedRaidThisTurnHandler,
  revealedThisTurnHandler,
  attackedThisTurnHandler,
} from './handlers';

export const HISTORY_CHECK_REGISTRY: Record<HistoryCheckValue, ConditionHandler> = {
  sidelinedThisTurn: sidelinedThisTurnHandler,
  noSidelinedThisTurn: noSidelinedThisTurnHandler,
  opponentSidelinedThisTurn: opponentSidelinedThisTurnHandler as ConditionHandler,
  noOpponentSidelinedThisTurn: noOpponentSidelinedThisTurnHandler as ConditionHandler,
  sidelinedByThisCardThisTurn: sidelinedByThisCardThisTurnHandler,
  sidelinedByOpponentAbility: sidelinedByOpponentAbilityHandler,
  sidelinedByCardName: sidelinedByCardNameHandler as ConditionHandler,
  playedThisTurn: playedThisTurnHandler as ConditionHandler,
  previousHandUse: previousHandUseHandler as ConditionHandler,
  restedThisTurn: restedThisTurnHandler as ConditionHandler,
  paidApCostThisTurn: paidApCostThisTurnHandler as ConditionHandler,
  abilityActivatedThisTurn: abilityActivatedThisTurnHandler as ConditionHandler,
  performedExtraDrawThisTurn: performedExtraDrawThisTurnHandler as ConditionHandler,
  triggerAbilityActivatedThisTurn: triggerAbilityActivatedThisTurnHandler as ConditionHandler,
  chosenByAbilityThisTurn: chosenByAbilityThisTurnHandler as ConditionHandler,
  movedToZoneThisTurn: movedToZoneThisTurnHandler as ConditionHandler,
  sourceLineMovesThisTurn: (G, _condition, sourceCardId, playerId) =>
    getSourceLineMovesThisTurn(G, playerId, sourceCardId) > 0,
  movedOutsideMovementPhaseThisTurn: movedOutsideMovementPhaseThisTurnHandler as ConditionHandler,
  abilityPlayedOrRaidedCharacterThisTurn:
    abilityPlayedOrRaidedCharacterThisTurnHandler as ConditionHandler,
  abilityPlayedExactInstanceThisTurn: abilityPlayedExactInstanceThisTurnHandler as ConditionHandler,
  completedRaidThisTurn: completedRaidThisTurnHandler as ConditionHandler,
  revealedThisTurn: revealedThisTurnHandler as ConditionHandler,
  revealedFromDeckThisTurn: revealedThisTurnHandler as ConditionHandler,
  attackedThisTurn: attackedThisTurnHandler as ConditionHandler,
  cardsDrawnThisTurn: cardsDrawnThisTurnHandler,
  lostBattleThisTurn: lostBattleThisTurnHandler as ConditionHandler,
  characterDealtDamage: characterDealtDamageHandler,
};

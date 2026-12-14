import {
  CardCondition,
  CardConditionCountFamily,
  CardConditionHistoryFamily,
  CardConditionLiteralFamily,
  CardConditionPresenceFamily,
  CardConditionResultFamily,
  CardConditionSourceFamily,
  CardConditionTurnWindowFamily,
  GameState,
} from '@core-types';
import { TriggerContext } from '../types';

export type ConditionType = CardCondition['type'];
export type ConditionBranch<TType extends ConditionType> = Extract<CardCondition, { type: TType }>;

export type ResultCondition = ConditionBranch<'battleResult' | 'triggerReason' | 'zoneChangeCause'>;
export type SourceMarkerCondition = ConditionBranch<'isSource' | 'isNotSource'>;
export type TurnCondition = ConditionBranch<
  'duringYourTurn' | 'duringOpponentsTurn' | 'onlyTurnPlayed'
>;
export type LiteralMarkerCondition = ConditionBranch<'never' | 'always'>;
export type CountThresholdCondition = CardConditionCountFamily;
export type PresenceCondition = CardConditionPresenceFamily;
export type HistoryCondition = CardConditionHistoryFamily;
export type ResultFamilyCondition = CardConditionResultFamily;
export type SourceFamilyCondition = CardConditionSourceFamily;
export type TurnWindowCondition = CardConditionTurnWindowFamily;
export type LiteralFamilyCondition = CardConditionLiteralFamily;

export type ConditionHandler<TCondition extends CardCondition = CardCondition> = (
  G: GameState,
  condition: TCondition,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
) => boolean;

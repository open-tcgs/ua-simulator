import { UnderCardMovementEventConditionSchema } from './history/underCardMovementEvent';
import { RevealEventConditionSchema } from './history/revealEvent';
import { TriggerPhaseConditionSchema } from './context/triggerPhase';
import { ConditionType, ConditionTypeSchema } from './type';
import { AccumulatedValueCheckConditionSchema } from './context/accumulatedValueCheck';
import { AlwaysConditionSchema } from './context/always';
import { CauseRestrictionConditionSchema } from './context/causeRestriction';
import { DuringOpponentsTurnConditionSchema } from './context/duringOpponentsTurn';
import { DuringYourTurnConditionSchema } from './context/duringYourTurn';
import { IsNotSourceConditionSchema } from './context/isNotSource';
import { IsSourceConditionSchema } from './context/isSource';
import { NeverConditionSchema } from './context/never';
import { OnlyTurnPlayedConditionSchema } from './context/onlyTurnPlayed';
import { AttackCountConditionSchema } from './count/attackCount';
import { AggregateCountConditionSchema } from './count/aggregateCount';
import { CardsUnderCountConditionSchema } from './count/cardsUnderCount';
import { EnergyCheckConditionSchema } from './count/energyCheck';
import { HandCountConditionSchema } from './count/handCount';
import { LifeCountConditionSchema } from './count/lifeCount';
import { RemovalCountConditionSchema } from './count/removalCount';
import { SidelineCountConditionSchema } from './count/sidelineCount';
import { ZoneCountConditionSchema } from './count/zoneCount';
import { AttackResultConditionSchema } from './combat/attackResult';
import { AttackWasBlockedConditionSchema } from './combat/attackWasBlocked';
import { BattleResultConditionSchema } from './combat/battleResult';
import { BpMinConditionSchema } from './combat/bpMin';
import { CombatPairMatchConditionSchema } from './combat/combatPairMatch';
import { InBattleConditionSchema } from './combat/inBattle';
import { IsRaidedConditionSchema } from './combat/isRaided';
import { DirectRaidBaseRestrictionConditionSchema } from './combat/directRaidBaseRestriction';
import { DirectReturnedRaidBaseRestrictionConditionSchema } from './combat/directReturnedRaidBaseRestriction';
import { AllCardsMatchConditionSchema } from './field/allCardsMatch';
import { CardExistsConditionSchema } from './field/cardExists';
import { FieldComparisonConditionSchema } from './field/fieldComparison';
import { RestCheckConditionSchema } from './field/restCheck';
import { ZoneCheckConditionSchema } from './field/zoneCheck';
import { HistoryCheckConditionSchema } from './history/historyCheck';
import { LastMovedCardMatchConditionSchema } from './history/lastMovedCardMatch';
import { LineMovementEventConditionSchema } from './history/lineMovementEvent';
import { SavedResultCardMatchConditionSchema } from './history/savedResultCardMatch';
import { SavedResultCountConditionSchema } from './history/savedResultCount';
import { RevealedEnergyComparisonConditionSchema } from './history/revealedEnergyComparison';
import { RevealedEnergyPatternConditionSchema } from './history/revealedEnergyPattern';
import { SavedResultEnergySumConditionSchema } from './history/savedResultEnergySum';
import { SavedResultZoneAggregateCountConditionSchema } from './history/savedResultZoneAggregateCount';
import { SavedScalarComparisonConditionSchema } from './history/savedScalarComparison';
import { TriggeringCardIsSourceConditionSchema } from './history/triggeringCardIsSource';
import { TriggeringCardMatchConditionSchema } from './history/triggeringCardMatch';
import { TriggerReasonConditionSchema } from './history/triggerReason';
import { ZoneChangeCauseConditionSchema } from './history/zoneChangeCause';

export const NonRecursiveCardConditionSchemaOptions = [
  SidelineCountConditionSchema,
  AttackCountConditionSchema,
  RemovalCountConditionSchema,
  CardsUnderCountConditionSchema,
  AggregateCountConditionSchema,
  LifeCountConditionSchema,
  ZoneCountConditionSchema,
  EnergyCheckConditionSchema,
  HandCountConditionSchema,
  BpMinConditionSchema,
  AttackResultConditionSchema,
  IsRaidedConditionSchema,
  DirectRaidBaseRestrictionConditionSchema,
  DirectReturnedRaidBaseRestrictionConditionSchema,
  CardExistsConditionSchema,
  AllCardsMatchConditionSchema,
  HistoryCheckConditionSchema,
  ZoneCheckConditionSchema,
  BattleResultConditionSchema,
  AttackWasBlockedConditionSchema,
  CombatPairMatchConditionSchema,
  RestCheckConditionSchema,
  IsSourceConditionSchema,
  IsNotSourceConditionSchema,
  TriggerReasonConditionSchema,
  ZoneChangeCauseConditionSchema,
  CauseRestrictionConditionSchema,
  NeverConditionSchema,
  AlwaysConditionSchema,
  LastMovedCardMatchConditionSchema,
  LineMovementEventConditionSchema,
  SavedResultCardMatchConditionSchema,
  SavedResultCountConditionSchema,
  RevealedEnergyComparisonConditionSchema,
  RevealedEnergyPatternConditionSchema,
  SavedResultEnergySumConditionSchema,
  SavedResultZoneAggregateCountConditionSchema,
  TriggeringCardMatchConditionSchema,
  TriggeringCardIsSourceConditionSchema,
  FieldComparisonConditionSchema,
  DuringYourTurnConditionSchema,
  DuringOpponentsTurnConditionSchema,
  OnlyTurnPlayedConditionSchema,
  AccumulatedValueCheckConditionSchema,
  SavedScalarComparisonConditionSchema,
  TriggerPhaseConditionSchema,
  RevealEventConditionSchema,
  UnderCardMovementEventConditionSchema,
  InBattleConditionSchema,
] as const;

export const CardConditionSchemaByType = {
  sidelineCount: SidelineCountConditionSchema,
  cardExists: CardExistsConditionSchema,
  allCardsMatch: AllCardsMatchConditionSchema,
  historyCheck: HistoryCheckConditionSchema,
  zoneCheck: ZoneCheckConditionSchema,
  attackCount: AttackCountConditionSchema,
  attackResult: AttackResultConditionSchema,
  battleResult: BattleResultConditionSchema,
  attackWasBlocked: AttackWasBlockedConditionSchema,
  combatPairMatch: CombatPairMatchConditionSchema,
  inBattle: InBattleConditionSchema,
  isRaided: IsRaidedConditionSchema,
  directRaidBaseRestriction: DirectRaidBaseRestrictionConditionSchema,
  directReturnedRaidBaseRestriction: DirectReturnedRaidBaseRestrictionConditionSchema,
  removalCount: RemovalCountConditionSchema,
  restCheck: RestCheckConditionSchema,
  isSource: IsSourceConditionSchema,
  isNotSource: IsNotSourceConditionSchema,
  cardsUnderCount: CardsUnderCountConditionSchema,
  aggregateCount: AggregateCountConditionSchema,
  lifeCount: LifeCountConditionSchema,
  zoneCount: ZoneCountConditionSchema,
  energyCheck: EnergyCheckConditionSchema,
  triggerReason: TriggerReasonConditionSchema,
  zoneChangeCause: ZoneChangeCauseConditionSchema,
  handCount: HandCountConditionSchema,
  causeRestriction: CauseRestrictionConditionSchema,
  bpMin: BpMinConditionSchema,
  never: NeverConditionSchema,
  always: AlwaysConditionSchema,
  lastMovedCardMatch: LastMovedCardMatchConditionSchema,
  savedResultCardMatch: SavedResultCardMatchConditionSchema,
  savedResultCount: SavedResultCountConditionSchema,
  revealedEnergyComparison: RevealedEnergyComparisonConditionSchema,
  revealedEnergyPattern: RevealedEnergyPatternConditionSchema,
  savedResultEnergySum: SavedResultEnergySumConditionSchema,
  savedResultZoneAggregateCount: SavedResultZoneAggregateCountConditionSchema,
  triggeringCardMatch: TriggeringCardMatchConditionSchema,
  fieldComparison: FieldComparisonConditionSchema,
  duringYourTurn: DuringYourTurnConditionSchema,
  duringOpponentsTurn: DuringOpponentsTurnConditionSchema,
  onlyTurnPlayed: OnlyTurnPlayedConditionSchema,
  accumulatedValueCheck: AccumulatedValueCheckConditionSchema,
  lineMovementEvent: LineMovementEventConditionSchema,
  triggeringCardIsSource: TriggeringCardIsSourceConditionSchema,
  savedScalarComparison: SavedScalarComparisonConditionSchema,
  triggerPhase: TriggerPhaseConditionSchema,
  revealEvent: RevealEventConditionSchema,
  underCardMovementEvent: UnderCardMovementEventConditionSchema,
} as const;

const COUNT_CONDITION_TYPES = [
  'sidelineCount',
  'attackCount',
  'removalCount',
  'cardsUnderCount',
  'aggregateCount',
  'lifeCount',
  'zoneCount',
  'handCount',
] as const;
const PRESENCE_CONDITION_TYPES = [
  'cardExists',
  'allCardsMatch',
  'zoneCheck',
  'restCheck',
  'energyCheck',
] as const;
const HISTORY_CONDITION_TYPES = [
  'historyCheck',
  'triggerReason',
  'zoneChangeCause',
  'lastMovedCardMatch',
  'lineMovementEvent',
  'savedResultCardMatch',
  'savedResultCount',
  'revealedEnergyComparison',
  'revealedEnergyPattern',
  'savedResultEnergySum',
  'savedResultZoneAggregateCount',
  'triggeringCardMatch',
  'triggeringCardIsSource',
  'fieldComparison',
  'onlyTurnPlayed',
  'triggerPhase',
  'revealEvent',
  'underCardMovementEvent',
] as const;
const RESULT_CONDITION_TYPES = [
  'attackResult',
  'battleResult',
  'attackWasBlocked',
  'combatPairMatch',
  'inBattle',
  'isRaided',
  'directRaidBaseRestriction',
  'directReturnedRaidBaseRestriction',
  'bpMin',
  'accumulatedValueCheck',
  'savedScalarComparison',
] as const;
const SOURCE_CONDITION_TYPES = ['isSource', 'isNotSource', 'causeRestriction'] as const;
const TURN_WINDOW_CONDITION_TYPES = ['duringYourTurn', 'duringOpponentsTurn'] as const;
const LITERAL_CONDITION_TYPES = ['never', 'always', 'anyOf'] as const;

export const ConditionTypeByFamily = {
  count: COUNT_CONDITION_TYPES,
  presence: PRESENCE_CONDITION_TYPES,
  history: HISTORY_CONDITION_TYPES,
  result: RESULT_CONDITION_TYPES,
  source: SOURCE_CONDITION_TYPES,
  turnWindow: TURN_WINDOW_CONDITION_TYPES,
  literal: LITERAL_CONDITION_TYPES,
} as const satisfies Record<string, readonly ConditionType[]>;

const familyTypeValues = Object.values(ConditionTypeByFamily).flat();
const uniqueFamilyTypeValues = new Set(familyTypeValues);
if (uniqueFamilyTypeValues.size !== familyTypeValues.length) {
  throw new Error('Card condition type families contain duplicate entries.');
}
if (uniqueFamilyTypeValues.size !== ConditionTypeSchema.options.length) {
  throw new Error('Card condition type families must cover every ConditionType exactly once.');
}

export {
  COUNT_CONDITION_TYPES,
  HISTORY_CONDITION_TYPES,
  LITERAL_CONDITION_TYPES,
  PRESENCE_CONDITION_TYPES,
  RESULT_CONDITION_TYPES,
  SOURCE_CONDITION_TYPES,
  TURN_WINDOW_CONDITION_TYPES,
};

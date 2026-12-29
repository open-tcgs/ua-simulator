import { z } from 'zod';
import { FieldAggregateCountSourceSchema } from './aggregateFieldCount';
import { ApCountSchema } from './apCount';
import { CardsDrawnThisTurnCountSchema } from './cardsDrawnThisTurn';
import { CardsUnderCountSchema } from './cardsUnderCount';
import { EnergyCountSchema } from './energyCount';
import { FieldCountSchema } from './fieldCount';
import { HandCountSchema } from './handCount';
import { HandCountDifferenceSchema } from './handCountDifference';
import { HighestFieldBpSchema } from './highestFieldBp';
import { HistoryCheckSchema } from './historyCheck';
import { LastActionResultCountSchema } from './lastActionResultCount';
import { PlayedCardHistoryCountSchema } from './playedCardHistory';
import { RemovalCountSchema } from './removalCount';
import { SavedResultCountSchema } from './savedResultCount';
import { SavedResultZoneAggregateCountSchema } from './savedResultZoneAggregate';
import { SavedResultKeywordValueSchema } from './savedResultKeywordValue';
import { SavedResultPrintedStatSchema } from './savedResultPrintedStat';
import { SidelineCountSchema } from './sidelineCount';
import { SourceLineMovesThisTurnCountSchema } from './sourceLineMovesThisTurn';
import { UnderCardAggregateCountSourceSchema } from './underCardAggregate';
import { ZoneAggregateCountSchema } from './zoneAggregate';

export const AggregateCountSourceSchema = z.discriminatedUnion('source', [
  FieldAggregateCountSourceSchema,
  UnderCardAggregateCountSourceSchema,
]);

export const DynamicCountSchema = z.discriminatedUnion('source', [
  RemovalCountSchema,
  SidelineCountSchema,
  EnergyCountSchema,
  HandCountSchema,
  HandCountDifferenceSchema,
  z.lazy(() => FieldCountSchema),
  ZoneAggregateCountSchema,
  SavedResultZoneAggregateCountSchema,
  SavedResultCountSchema,
  LastActionResultCountSchema,
  CardsUnderCountSchema,
  HighestFieldBpSchema,
  HistoryCheckSchema,
  PlayedCardHistoryCountSchema,
  SavedResultKeywordValueSchema,
  SavedResultPrintedStatSchema,
  CardsDrawnThisTurnCountSchema,
  ApCountSchema,
  SourceLineMovesThisTurnCountSchema,
]);

export type AggregateCountSource = z.infer<typeof AggregateCountSourceSchema>;
export type DynamicCount = z.infer<typeof DynamicCountSchema>;

import type { GameEvent } from '../gameEvent';

export type TurnHeader = { type: 'turnHeader'; turn: number; playerId: string };
export type MatchLogEntry = (GameEvent | TurnHeader) & { id?: string };

export interface TurnHistory {
  canApDraw: boolean;
  canMoveCards: boolean;
  cardsMovedBetweenLines?: string[];
  sidelinedThisTurn: boolean;
  cardsSidelinedByAbility: string[]; // Track IDs
  opponentSidelinedThisTurn: boolean;
  attackCount: Record<string, number>; // cardInstanceId -> count
  attackCountByPlayer?: Record<string, number>; // playerId -> count
  blockCount: Record<string, number>; // cardInstanceId -> count
  events: GameEvent[];
  usedAbilities: string[]; // ability.id tracking for OPT
  usedNamedAbilities: string[]; // One entry for each committed use of a named ability this turn
  handPlayPreventedPlayers?: string[];
  processedEventCount: number;
}

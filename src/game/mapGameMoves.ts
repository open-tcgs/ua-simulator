import type { Game, PhaseConfig } from 'boardgame.io';
import type { GameState } from '../types/gameState/state';

type MapMoves = (
  moves: NonNullable<Game<GameState>['moves']>,
) => NonNullable<Game<GameState>['moves']>;

function mapTurn(turn: Game<GameState>['turn'], map: MapMoves): Game<GameState>['turn'] {
  if (!turn?.stages) return turn;
  return {
    ...turn,
    stages: Object.fromEntries(
      Object.entries(turn.stages).map(([name, stage]) => [
        name,
        { ...stage, moves: stage.moves && map(stage.moves) },
      ]),
    ),
  };
}

function mapPhase(phase: PhaseConfig<GameState>, map: MapMoves): PhaseConfig<GameState> {
  return {
    ...phase,
    moves: phase.moves && map(phase.moves),
    turn: mapTurn(phase.turn, map),
  };
}

export function mapGameMoves(game: Game<GameState>, map: MapMoves): Game<GameState> {
  return {
    ...game,
    moves: game.moves && map(game.moves),
    turn: mapTurn(game.turn, map),
    phases:
      game.phases &&
      Object.fromEntries(
        Object.entries(game.phases).map(([name, phase]) => [name, mapPhase(phase, map)]),
      ),
  };
}

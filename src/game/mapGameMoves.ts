import type { Game, PhaseConfig } from 'boardgame.io';
import type { GameState } from '../types/gameState/state';

type MapMoves = (
  moves: NonNullable<Game<GameState>['moves']>,
) => NonNullable<Game<GameState>['moves']>;

function mapPhase(phase: PhaseConfig<GameState>, map: MapMoves): PhaseConfig<GameState> {
  const stages = phase.turn?.stages;
  return {
    ...phase,
    moves: phase.moves && map(phase.moves),
    turn: phase.turn && {
      ...phase.turn,
      stages:
        stages &&
        Object.fromEntries(
          Object.entries(stages).map(([name, stage]) => [
            name,
            { ...stage, moves: stage.moves && map(stage.moves) },
          ]),
        ),
    },
  };
}

export function mapGameMoves(game: Game<GameState>, map: MapMoves): Game<GameState> {
  return {
    ...game,
    moves: game.moves && map(game.moves),
    phases:
      game.phases &&
      Object.fromEntries(
        Object.entries(game.phases).map(([name, phase]) => [name, mapPhase(phase, map)]),
      ),
  };
}

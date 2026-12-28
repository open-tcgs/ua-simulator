import type { Ctx, FnContext, Game, MoveFn, MoveMap, PhaseConfig, TurnConfig } from 'boardgame.io';
import { INVALID_MOVE } from 'boardgame.io/core';
import type { LeanCardState } from '../types/gameState/leanCardState';
import type { GameState } from '../types/gameState/state';
import { createGame } from './createGame';
import {
  applyLeanCardMove,
  createLeanCardState,
  projectLeanPlayerView,
  readLeanCardState,
} from './movement/leanCardState';
import type { CardDefinitionLookup } from './selectors/cardDefinitionResolver';
import type { DeckDefaults, SetupData } from './setupGame';

// Admit only the moves covered by the lean lifecycle. Interactive resolution has
// additional state contracts and will be enabled as those contracts are migrated.
const lifecycleMoves = new Set([
  'rollForTurnOrder',
  'chooseTurnOrder',
  'keepHand',
  'confirmHand',
  'mulligan',
  'enterMain',
  'playToLine',
  'playToEnergy',
  'playToFrontLine',
  'moveToFrontLine',
  'moveToEnergyLine',
  'moveBetweenLinesBatch',
  'endMain',
  'endCombat',
  'endTurn',
]);

function read<Result>(
  lookup: CardDefinitionLookup,
  method: (context: FnContext<GameState>) => Result,
) {
  return (context: FnContext<LeanCardState>): Result =>
    readLeanCardState(context.G, lookup, (G) => method({ ...context, G }));
}

function run(
  lookup: CardDefinitionLookup,
  state: LeanCardState,
  method: (G: GameState) => void | GameState | typeof INVALID_MOVE,
) {
  const next = applyLeanCardMove(state, lookup, method);
  if (next.result === INVALID_MOVE) return INVALID_MOVE;
  if (next.result !== undefined) throw new Error('Lean game methods must update state in place');
  return next.state;
}

function hook(lookup: CardDefinitionLookup, method: PhaseConfig<GameState>['onBegin']) {
  if (!method) return;
  return (context: FnContext<LeanCardState>) => {
    const next = run(lookup, context.G, (G) => method({ ...context, G }));
    if (next === INVALID_MOVE) throw new Error('Lean lifecycle hook rejected its transition');
    return next;
  };
}

function mapMoves(
  lookup: CardDefinitionLookup,
  moves: MoveMap<GameState> = {},
): MoveMap<LeanCardState> {
  const moveOption = (
    option: boolean | ((context: { G: GameState; ctx: Ctx }) => boolean) | undefined,
  ) =>
    typeof option === 'function'
      ? ({ G, ctx }: { G: LeanCardState; ctx: Ctx }) =>
          readLeanCardState(G, lookup, (view) => option({ G: view, ctx }))
      : option;

  return Object.fromEntries(
    Object.entries(moves)
      .filter(([name]) => lifecycleMoves.has(name))
      .map(([name, move]) => {
        const method = typeof move === 'function' ? move : move.move;
        const wrapped: MoveFn<LeanCardState> = (context, ...args) =>
          run(lookup, context.G, (G) => method({ ...context, G }, ...args));
        if (typeof move === 'function') return [name, wrapped];
        const { redact, undoable, ...options } = move;
        return [
          name,
          { ...options, move: wrapped, redact: moveOption(redact), undoable: moveOption(undoable) },
        ];
      }),
  );
}

function mapTurn(
  lookup: CardDefinitionLookup,
  turn: TurnConfig<GameState>,
): TurnConfig<LeanCardState> {
  const { order, stages } = turn;
  return {
    activePlayers: turn.activePlayers,
    minMoves: turn.minMoves,
    maxMoves: turn.maxMoves,
    onBegin: hook(lookup, turn.onBegin),
    onEnd: hook(lookup, turn.onEnd),
    endIf: turn.endIf && read(lookup, turn.endIf),
    order: order && {
      first: read(lookup, order.first),
      next: read(lookup, order.next),
      playOrder: order.playOrder && read(lookup, order.playOrder),
    },
    stages: Object.fromEntries(
      Object.entries(stages ?? {}).map(([name, stage]) => [
        name,
        { ...stage, moves: mapMoves(lookup, stage.moves) },
      ]),
    ),
  };
}

function mapPhase(
  lookup: CardDefinitionLookup,
  phase: PhaseConfig<GameState>,
): PhaseConfig<LeanCardState> {
  return {
    start: phase.start,
    next: typeof phase.next === 'function' ? read(lookup, phase.next) : phase.next,
    onBegin: hook(lookup, phase.onBegin),
    onEnd: hook(lookup, phase.onEnd),
    endIf: phase.endIf && read(lookup, phase.endIf),
    moves: mapMoves(lookup, phase.moves),
    turn: phase.turn && mapTurn(lookup, phase.turn),
  };
}

/** Experimental game for matches whose two decks have been admitted at creation.
 * Its transport must project the opening snapshot with projectLeanInitialSync. */
export function createLeanGame(
  defaults: DeckDefaults,
  lookup: CardDefinitionLookup,
): Game<LeanCardState> {
  const legacy = createGame(defaults);
  return {
    name: legacy.name,
    disableUndo: legacy.disableUndo,
    minPlayers: legacy.minPlayers,
    maxPlayers: legacy.maxPlayers,
    validateSetupData: (data: SetupData | undefined, numPlayers) => {
      if (!(data?.p1Deck ?? data?.playerOneDeck) || !(data?.p2Deck ?? data?.playerTwoDeck))
        return 'Lean matches require both decks at creation';
      return legacy.validateSetupData?.(data, numPlayers);
    },
    setup: (context, data) => createLeanCardState(legacy.setup!(context, data), lookup),
    phases: Object.fromEntries(
      Object.entries(legacy.phases ?? {}).map(([name, phase]) => [name, mapPhase(lookup, phase)]),
    ),
    moves: mapMoves(lookup, legacy.moves),
    endIf: legacy.endIf && read(lookup, legacy.endIf),
    playerView: ({ G, ctx, playerID }) => projectLeanPlayerView(G, lookup, ctx, playerID),
  };
}

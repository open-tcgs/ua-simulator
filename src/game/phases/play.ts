import { registryGameMethod } from '../movement/registryGameMethod';
import { PhaseConfig, Ctx, FnContext } from 'boardgame.io';
import { GameState } from '../../types';
import {
  mainStage,
  combatStage,
  endStage,
  blockStage,
  resolveAbilitiesStage,
  chooseScalarStage,
  drawChoiceStage,
  pickApTargetStage,
  pickAbilityTargetStage,
  pickAbilityChoiceStage,
  pickFieldReplacementStage,
  pickMoveReplacementStage,
  orderDeckCardsStage,
  orderTriggersStage,
} from '../stages';
import { removeCardsFromHandStage } from '../stages/removeCardsFromHand';
import { processStartOfTurn } from '../stages/start';
import { idleStage } from '../stages/idle';

// Tier 2: Orchestration (Pure logic with G and IDs)
import { sharedMoves } from '../stages/sharedMoves';

const getFirstPlayer = ({ G, ctx }: { G: GameState; ctx: Ctx }) => {
  if (G.preGame?.firstPlayer) {
    return ctx.playOrder.indexOf(G.preGame.firstPlayer);
  }
  return 0;
};

const getNextPlayer = ({ ctx }: { ctx: Ctx }) => (ctx.playOrderPos + 1) % ctx.numPlayers;

// Tier 3: Wrapper (Context handling)
export const playPhase: PhaseConfig<GameState> = {
  turn: {
    activePlayers: { currentPlayer: 'main', others: 'idle' },
    order: {
      first: getFirstPlayer,
      next: getNextPlayer,
    },
    onBegin: registryGameMethod(({ G, ctx, events }: FnContext<GameState>) => {
      processStartOfTurn({ G, ctx, events });
    }),
    stages: {
      main: mainStage,
      combat: combatStage,
      end: endStage,
      block: blockStage,
      resolveAbilities: resolveAbilitiesStage,
      chooseScalar: chooseScalarStage,
      drawChoice: drawChoiceStage,
      pickApTarget: pickApTargetStage,
      pickAbilityTarget: pickAbilityTargetStage,
      pickRaidTarget: pickAbilityTargetStage,
      pickAbilityChoice: pickAbilityChoiceStage,
      pickFieldReplacement: pickFieldReplacementStage,
      pickMoveReplacement: pickMoveReplacementStage,
      orderDeckCards: orderDeckCardsStage,
      orderTriggers: orderTriggersStage,
      removeCardsFromHand: removeCardsFromHandStage,
      idle: idleStage,
    },
  },
  moves: {
    ...sharedMoves,
  },
};

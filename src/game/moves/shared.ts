import { cardStorage } from '../movement/cardStorage';
import { canUseDrawWindow, closeDrawWindow } from '../turnPhase';
import { GameState, INVALID_MOVE } from '@core-types';
import { payAp } from '../atoms';
import { executeDrawForPlayer } from '../actions/draw';
import { getPlayerField, EffectResolver } from '../effectResolver';
import { fieldEffectSources } from '../effectResolver/queries/liveEffectProviders';

export function getExtraDrawCost(G: GameState, playerId: string): number {
  const turnPlayerId = G.turnPlayerId ?? playerId;
  let reduction = 0;
  for (const card of fieldEffectSources(G, playerId, ['frontLine', 'energyLine'])) {
    const result = EffectResolver.query.evaluateCardPassives(G, card, playerId, turnPlayerId, [
      'reduceExtraDrawCost',
    ]);
    reduction += result.extraDrawCostReduction;
  }

  return Math.max(0, 1 - reduction);
}

/** Shared non-mutating eligibility check for the public extra-draw move. */
export function canPayApDraw(G: GameState, playerId: string): boolean {
  const field = getPlayerField(G, playerId);
  return (
    field.deck.length > 0 &&
    canUseDrawWindow(G) &&
    field.apAvailable >= getExtraDrawCost(G, playerId)
  );
}

export const orchestration = {
  payApDraw: (G: GameState, playerID: string) => {
    const field = getPlayerField(G, playerID);
    if (field.deck.length === 0) return INVALID_MOVE;
    const extraDrawCost = getExtraDrawCost(G, playerID);

    if (!canPayApDraw(G, playerID)) {
      if (!canUseDrawWindow(G)) {
        throw new Error('Extra draw is not available');
      }
      throw new Error('No AP available to pay for draw');
    }

    const success = extraDrawCost === 0 || payAp(field, extraDrawCost);

    if (success) {
      executeDrawForPlayer(G, playerID, 'hand', 1, 'extraDraw');
      closeDrawWindow(G);
      G.turnHistory.events.push({
        type: 'extraDraw',
        playerId: playerID,
        paidAp: extraDrawCost > 0,
      });
    } else {
      throw new Error('Failed to pay AP');
    }
  },

  debugKillPlayer: (G: GameState, playerID: string) => {
    const field = getPlayerField(G, playerID);
    cardStorage.replaceZone(field, 'life', []);
  },
};

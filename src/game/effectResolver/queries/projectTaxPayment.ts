import type { AbilityCost, GameState } from '@core-types';
import { projectHandTax } from '../../movement/projectHandTax';
import { payAbilityAp } from '../mutators/recordApPayment';
import { getPlayerField } from './getPlayerField';
import { restCostEvent } from './restTargetCost';

/** Project a validated payment for the next tax's eligibility checks. */
export function projectTaxPayment(
  G: GameState,
  playerId: string,
  sourceCardId: string,
  cost: AbilityCost | undefined,
  ids: string[],
): GameState {
  if (!cost?.restTarget && !cost?.ap) return ids.length ? projectHandTax(G, playerId, ids) : G;
  const field = getPlayerField(G, playerId);
  const key = playerId === G.playerId ? 'playerField' : 'playerTwoField';
  const events = [...G.turnHistory.events];
  const next = { ...G, turnHistory: { ...G.turnHistory, events } };
  if (cost.restTarget) {
    const id = ids[0]!;
    const zone = field.frontLine.some((card) => card.gameCardId === id)
      ? 'frontLine'
      : 'energyLine';
    const line = field[zone].map((card) =>
      card.gameCardId === id ? { ...card, restForDuration: 1 } : card,
    );
    events.push(restCostEvent(G, id, sourceCardId, playerId, 'targetingTax'));
    next[key] = { ...field, [zone]: line };
    return next;
  }
  const projected = { ...field, apLine: field.apLine.map((card) => ({ ...card })) };
  next[key] = projected;
  payAbilityAp(next, projected, cost.ap, sourceCardId, playerId);
  return ids.length ? projectHandTax(next, playerId, ids) : next;
}

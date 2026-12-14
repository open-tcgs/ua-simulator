import { GameState } from '@core-types';
import { payPlayAp } from '../mutators/payPlayAp';
import { consumeQuotedPlayCostReductions } from '../mutators/consumePlayCostReductions';
import { recordApPayment } from '../mutators/recordApPayment';
import { quotePlayCost } from '../queries/getEffectivePlayCost';
import {
  canPlayCard,
  findCardById,
  getPlayerField,
  resolvePendingPlaySourceZone,
} from '../queries';

function payPendingPlayApCost(
  G: GameState,
  card: NonNullable<ReturnType<typeof findCardById>>,
  playerId: string,
  apCost: number,
  ignoreAp: boolean | undefined,
): number | undefined {
  if (ignoreAp) return 0;

  const field = getPlayerField(G, playerId);
  if (!payPlayAp(field, apCost)) {
    return undefined;
  }

  recordApPayment(G, card.gameCardId, playerId, apCost, 'playCost');
  return apCost;
}

function getPendingCostContext(
  G: GameState,
  pending: NonNullable<GameState['pendingPlayCard']>,
  selectedRaidBaseCardId?: string,
) {
  return {
    ignoreAp: pending.ignoreAp,
    ignoreEnergy: pending.ignoreEnergy,
    playAsRaid: pending.isRaid,
    raidBaseCardId:
      selectedRaidBaseCardId ??
      (pending.effectRaid && 'baseCardId' in pending.effectRaid
        ? pending.effectRaid.baseCardId
        : undefined),
    sourceZone:
      resolvePendingPlaySourceZone(G, pending.cardId, pending.fromZone) ?? pending.fromZone,
  };
}

export function settlePendingPlayCardCost(
  G: GameState,
  fallbackPlayerId: string,
  selectedRaidBaseCardId?: string,
): boolean {
  const pendingPlayCard = G.pendingPlayCard;
  if (!pendingPlayCard?.paySelectedCardCost || pendingPlayCard.apCostPaid !== undefined) {
    return true;
  }

  const playerId = pendingPlayCard.playerId || fallbackPlayerId;
  const card = findCardById(G, pendingPlayCard.cardId);
  if (!card) {
    return false;
  }

  const field = getPlayerField(G, playerId);
  const ignoreCost = getPendingCostContext(G, pendingPlayCard, selectedRaidBaseCardId);
  const quote = quotePlayCost(
    G,
    card,
    playerId,
    ignoreCost.sourceZone,
    pendingPlayCard.isRaid ? 'raid' : 'play',
    ignoreCost.raidBaseCardId,
  );

  if (!canPlayCard(G, field, card, playerId, ignoreCost, quote.cost)) {
    return false;
  }

  const apCostPaid = payPendingPlayApCost(
    G,
    card,
    playerId,
    quote.cost.apCost,
    pendingPlayCard.ignoreAp,
  );
  if (apCostPaid === undefined) {
    return false;
  }
  pendingPlayCard.apCostPaid = apCostPaid;

  consumeQuotedPlayCostReductions(G, quote);
  return true;
}

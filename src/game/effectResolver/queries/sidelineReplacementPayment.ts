import type { GameState } from '../../../types/gameState/state';
import type { CardInstance } from '../../atoms/runtimeCard';
import { findCardContainer } from './findCardContainer';
import { findCardById } from './findCardById';
import { isTargetProtected } from './isTargetProtected';
import { getTurnPlayerId } from './getTurnPlayerId';

/** Exact, still-live payment for a sideline-only replacement. Never substitutes another instance. */
export function getSidelineReplacementPaymentCard(
  G: GameState,
  providerSourceId: string,
  playerId: string,
  paymentSource: 'source' | 'raidBase',
  expectedPaymentCardId?: string,
): CardInstance | undefined {
  const provider = findCardById(G, providerSourceId);
  const location = findCardContainer(G, providerSourceId);
  if (!provider || !location || location.playerId !== playerId) return undefined;
  if (location.zone !== 'frontLine' && location.zone !== 'energyLine') return undefined;
  const payment = resolvePayment(provider, location.zone, paymentSource);
  if (!payment || (expectedPaymentCardId && payment.gameCardId !== expectedPaymentCardId))
    return undefined;
  if (
    isTargetProtected(
      G,
      payment,
      providerSourceId,
      playerId,
      'sideline',
      'sidelined',
      'cost',
      getTurnPlayerId(G),
    )
  )
    return undefined;
  return payment;
}

function resolvePayment(
  provider: CardInstance,
  providerZone: string,
  paymentSource: 'source' | 'raidBase',
): CardInstance | undefined {
  if (paymentSource === 'source') return providerZone === 'frontLine' ? provider : undefined;
  if (!provider.isRaided || !provider.raidedCard) return undefined;
  return provider.cardsUnder?.find((card) => card.gameCardId === provider.raidedCard);
}

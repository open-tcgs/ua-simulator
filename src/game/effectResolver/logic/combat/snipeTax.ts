import type { CardInstance, GameState } from '@core-types';
import { getAttacker } from '../../queries/getAttacker';
import { getOpponentField } from '../../queries/getOpponentField';
import { isLegalSnipeTarget } from '../../queries/snipeTargetRestrictions';
import {
  canConfirmTaxPayment,
  getPendingTaxChoices,
  getTargetingTaxesForCard,
} from '../../queries/targetingTaxes';
import { createResolutionDecision } from '../resolutionDecision';
import { payCurrentTax } from '../confirmAbilityTargets/handleUnpaidTaxes';
import type { ConfirmAbilityTargetsResult } from '../confirmAbilityTargets/types';

function waitForPayment(G: GameState, playerId: string, sourceCardId: string) {
  const active = G.activeResolution!;
  active.targets = [];
  active.validTargets = getPendingTaxChoices(G, playerId, sourceCardId);
  active.resolutionDecision = createResolutionDecision();
  return { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget', playerId } as const;
}

export function beginSnipeTax(
  G: GameState,
  attacker: CardInstance,
  target: CardInstance,
  playerId: string,
) {
  const sourceCardId = attacker.gameCardId;
  const unpaidTaxes = getTargetingTaxesForCard(
    G,
    target.gameCardId,
    { sourceCardId, playerId },
    'snipe',
  );
  if (!unpaidTaxes.length) return;
  // Use the existing cost picker without enqueueing a second on-attack trigger.
  G.activeResolution = {
    playerId,
    sourceCardId,
    isPayingCost: true,
    unpaidTaxes,
    snipeTaxTargetId: target.gameCardId,
    ability: {
      id: attacker.cardNumber + '-onAttack-snipeTax',
      timing: 'onAttack',
      description: 'Pay the additional cost to target this character with Snipe.',
      actions: [],
    },
  };
  return waitForPayment(G, playerId, sourceCardId);
}

export function commitSnipeTarget(G: GameState, index: number, cardId: string) {
  G.combatState.snipeTargetIndex = index;
  G.combatState.snipeTargetCardId = cardId;
  G.combatState.blockerCardId = cardId;
}

function pendingAttacker(G: GameState, playerId: string) {
  const active = G.activeResolution;
  const attacker = getAttacker(G);
  const combat = G.combatState;
  if (
    !active?.snipeTaxTargetId ||
    active.playerId !== playerId ||
    !attacker ||
    attacker.gameCardId !== active.sourceCardId ||
    combat.phase !== 'SNIPE_TARGETING' ||
    combat.attackerId !== playerId ||
    combat.snipeTargetIndex !== null
  )
    return;
  return attacker;
}

function pendingSnipe(G: GameState, playerId: string) {
  const attacker = pendingAttacker(G, playerId);
  if (!attacker) return;
  const active = G.activeResolution!;
  const line = getOpponentField(G, playerId).frontLine;
  const index = line.findIndex((c) => c.gameCardId === active.snipeTaxTargetId);
  const target = line[index];
  if (!target || active.unpaidTaxes?.[0]?.cardId !== target.gameCardId) return;
  if (!active.paidTaxCardIds?.length && !isLegalSnipeTarget(G, target, attacker, playerId)) return;
  return { index, cardId: target.gameCardId, playerId, sourceCardId: attacker.gameCardId };
}

export function canConfirmSnipeTax(G: GameState, playerId: string) {
  const pending = pendingSnipe(G, playerId);
  return !!pending && canConfirmTaxPayment(G, pending);
}

export function confirmSnipeTax(G: GameState, playerId: string): ConfirmAbilityTargetsResult {
  const pending = pendingSnipe(G, playerId);
  if (!pending) return { status: 'INVALID' };
  const payment = payCurrentTax(G, pending);
  if (payment !== true) return payment;
  const active = G.activeResolution!;
  active.unpaidTaxes!.shift();
  if (active.unpaidTaxes!.length) {
    active.paidTaxCardIds = [pending.cardId];
    return waitForPayment(G, playerId, pending.sourceCardId);
  }
  G.activeResolution = undefined;
  commitSnipeTarget(G, pending.index, pending.cardId);
  return { status: 'CONTINUE', initialCount: 0, playerId };
}

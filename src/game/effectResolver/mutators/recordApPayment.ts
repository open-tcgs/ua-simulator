import type {
  AbilityTiming,
  ApPaymentSource,
  CardInstanceId,
  Field,
  GameState,
  TurnPhase,
} from '@core-types';
import { resolveTurnPhase } from '../../turnPhase';

const ATTACK_PAYMENT_TIMINGS = new Set<AbilityTiming>([
  'onAttack',
  'onAttackWin',
  'onBlockWin',
  'onBattleWin',
  'onAttackEnd',
  'whenBlocking',
  'onCombatBegin',
  'onCombatPhaseEnd',
]);

function getPaymentTiming(G: GameState): AbilityTiming | undefined {
  return G.activeResolution?.ability?.timing ?? G.pendingAbilities[0]?.ability?.timing;
}

function isAttackPayment(G: GameState, timing?: AbilityTiming): boolean {
  return (
    G.stage === 'combat' ||
    G.stage === 'block' ||
    G.combatState.attackerIndex !== null ||
    G.combatState.attackerId !== null ||
    (timing !== undefined && ATTACK_PAYMENT_TIMINGS.has(timing))
  );
}

function resolveApPaymentPhase(G: GameState, timing?: AbilityTiming): TurnPhase {
  if (isAttackPayment(G, timing)) {
    return 'attack';
  }

  return resolveTurnPhase(G);
}

export function recordApPayment(
  G: GameState,
  cardId: CardInstanceId,
  playerId: string,
  amount: number,
  paymentSource: ApPaymentSource,
): void {
  if (amount <= 0) return;

  const timing = getPaymentTiming(G);
  G.turnHistory.events.push({
    type: 'paidAbilityAp',
    cardId,
    playerId,
    amount,
    phase: resolveApPaymentPhase(G, timing),
    paymentSource,
    timing,
  });
}

export function payAbilityAp(
  G: GameState,
  field: Field,
  amount: number | undefined,
  sourceCardId: string,
  playerId: string,
) {
  if (!amount) return;
  field.apAvailable -= amount;
  let apToDeduct = amount;
  for (const apCard of field.apLine) {
    if (apCard.isAvailable && !apCard.isUsed && apToDeduct > 0) {
      apCard.isUsed = true;
      apToDeduct--;
    }
  }
  recordApPayment(G, sourceCardId, playerId, amount, 'abilityCost');
}

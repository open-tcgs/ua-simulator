import type {
  AbilityTiming,
  ApPaymentSource,
  CardInstanceId,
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

import { GameState, Stage } from '@core-types';
import { payCost } from '../../mutators/payCost';
import { confirmAbilityTargets } from './confirmAbilityTargets';
import {
  getPendingTaxChoices,
  canConfirmTaxPayment,
  taxPaymentSource,
} from '../../queries/targetingTaxes';
import type { ConfirmAbilityTargetsResult } from './types';

function getWaitingStage(stage: GameState['stage']): Stage | null {
  return stage ?? null;
}

function waitForNextTax(
  pending: NonNullable<GameState['pendingAbilities'][0]>,
): ConfirmAbilityTargetsResult {
  return { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget', playerId: pending.playerId };
}

function restoreSelectedTargets(G: GameState): void {
  if (!G.activeResolution) return;
  G.activeResolution.targets = [...(G.activeResolution.selectedTargets || [])];
  G.activeResolution.selectedTargets = undefined;
  G.activeResolution.validTargets = undefined;
}

function propagateWaitingResult(
  result: ConfirmAbilityTargetsResult,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
): ConfirmAbilityTargetsResult {
  if (result.status !== 'WAITING_FOR_INPUT') return result;

  const stage = getWaitingStage(result.stage);
  if (!stage) return { status: 'INVALID' };
  return { status: 'WAITING_FOR_INPUT', stage, playerId: result.playerId || pending.playerId };
}

export function handleUnpaidTaxes(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
): ConfirmAbilityTargetsResult {
  const payment = payCurrentTax(G, pending);
  if (payment !== true) return payment;
  return processTaxPayment(G, pending);
}

export function payCurrentTax(
  G: GameState,
  pending: Pick<GameState['pendingAbilities'][number], 'playerId' | 'sourceCardId'>,
): true | ConfirmAbilityTargetsResult {
  if (!G.activeResolution) return { status: 'INVALID' };
  const taxInfo = G.activeResolution.unpaidTaxes?.[0];
  if (!taxInfo || !canConfirmTaxPayment(G, pending)) return { status: 'INVALID' };
  const selectedCostTargets = G.activeResolution.targets ?? [];

  const result = payCost(
    G,
    taxInfo.tax?.cost || {},
    taxPaymentSource(taxInfo, pending.sourceCardId),
    pending.playerId,
    selectedCostTargets,
    false,
    'targetingTax',
  );
  return taxPaymentResult(result);
}

function taxPaymentResult(result: ReturnType<typeof payCost>): true | ConfirmAbilityTargetsResult {
  if (typeof result === 'boolean') return result || { status: 'INVALID' };
  if (result.status === 'COMPLETE') return true;
  if (result.status === 'INVALID') return { status: 'INVALID' };
  return { status: result.status, stage: result.stage, playerId: result.playerId };
}

export function processTaxPayment(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
): ConfirmAbilityTargetsResult {
  if (!G.activeResolution) return { status: 'INVALID' };

  const paidTax = G.activeResolution.unpaidTaxes?.shift();
  if (paidTax) {
    G.activeResolution.paidTaxCardIds = [
      ...(G.activeResolution.paidTaxCardIds || []),
      paidTax.cardId,
    ];
  }
  G.activeResolution.isPayingCost = false;
  G.activeResolution.targets = [];

  if (G.activeResolution.unpaidTaxes && G.activeResolution.unpaidTaxes.length > 0) {
    G.activeResolution.isPayingCost = true;
    G.activeResolution.validTargets = getPendingTaxChoices(
      G,
      pending.playerId,
      pending.sourceCardId,
    );
    return waitForNextTax(pending);
  }

  restoreSelectedTargets(G);

  const result = confirmAbilityTargets(G, pending.playerId);
  return propagateWaitingResult(result, pending);
}

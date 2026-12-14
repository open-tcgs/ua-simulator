import { GameState, Stage } from '@core-types';
import { payCost } from '../../mutators/payCost';
import { markAbilityUsed } from '../../mutators/markAbilityUsed';
import type { ConfirmAbilityTargetsResult } from './types';

function getWaitingStage(stage: GameState['stage']): Stage | null {
  return stage ?? null;
}

function resolveCostPaymentResult(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  result: ReturnType<typeof payCost>,
): { status: 'WAITING_FOR_INPUT'; stage: Stage; playerId: string } | { status: 'INVALID' } | null {
  if (!result) return { status: 'INVALID' };
  if (typeof result !== 'object' || !('status' in result)) return null;

  const stage = getWaitingStage(result.stage);
  if (!stage) return { status: 'INVALID' };
  return { status: 'WAITING_FOR_INPUT', stage, playerId: result.playerId || pending.playerId };
}

export function handleCostPayment(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
): ConfirmAbilityTargetsResult {
  if (!G.activeResolution) return { status: 'INVALID' };
  const targets = G.activeResolution.targets || [];
  if (targets.length === 0) return { status: 'INVALID' };
  const selectedCostTargets = targets.length === 1 ? targets[0] : targets;

  const result = payCost(
    G,
    pending.ability.cost || {},
    pending.sourceCardId,
    pending.playerId,
    selectedCostTargets,
    false,
  );
  const interruption = resolveCostPaymentResult(G, pending, result);
  if (interruption) return interruption;

  pending.costPaid = true;
  markAbilityUsed(G, pending.ability, pending.playerId);
  G.activeResolution.isPayingCost = false;
  G.activeResolution.targets = [];
  G.activeResolution.validTargets = undefined;
  G.activeResolution.handToSidelineEnergyProfiles = undefined;
  G.activeResolution.pendingHandToSidelineEnergyDecision = undefined;

  return {
    status: 'CONTINUE',
    initialCount: G.activeResolution.lastActionResultCount || 0,
  };
}

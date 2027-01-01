import type { GameState } from '@core-types';
import type { ResolutionResult } from '../types';
import { reviseResolutionDecision } from '../logic/resolutionDecision';
import { compare } from '../compare';
import type { ConditionBranch, ConditionHandler } from './types';

export function publicTopReference(G: GameState, lookId: string) {
  const window = G.activeResolution?.deckWindows?.[lookId];
  if (window?.visibility !== 'reveal') return;
  return window.revealResult?.topCardReference;
}

type Comparison = ConditionBranch<'revealedEnergyComparison'>;

function comparisonCards(G: GameState, condition: Comparison) {
  const left = publicTopReference(G, condition.lookId);
  const right = publicTopReference(G, condition.otherLookId);
  if (!left || !right || left.ownerId === right.ownerId) return;
  return [condition.lookId, condition.otherLookId].map((lookId, index) => {
    const card = index === 0 ? left : right;
    const options = [...new Set(card.requiredEnergyProfiles.map((p) => p.requiredEnergy))];
    const selected = G.activeResolution?.deckWindows?.[lookId]?.revealResult?.comparisonEnergy;
    return {
      lookId,
      ownerId: card.ownerId,
      batchId: card.batchId,
      options,
      value: options.length === 1 ? options[0] : selected,
    };
  });
}

// Order only the prompts by public reveal chronology. Keep operands in printed order.
export function pendingEnergyChoice(G: GameState, condition: Comparison) {
  return comparisonCards(G, condition)
    ?.filter((card) => card.value === undefined)
    .sort((a, b) => a.batchId - b.batchId)[0];
}

export function prepareEnergyComparison(
  G: GameState,
  next: NonNullable<ReturnType<typeof pendingEnergyChoice>>,
): ResolutionResult | undefined {
  const active = G.activeResolution;
  if (!active) return;
  const { lookId, ownerId, options } = next;
  active.scalarChoice = {
    resultKey: 'requiredEnergy',
    energyComparison: { lookId, ownerId },
    options,
  };
  active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision);
  return { status: 'WAITING_FOR_INPUT', stage: 'chooseScalar', playerId: ownerId };
}

export const revealedEnergyComparisonHandler: ConditionHandler<Comparison> = (G, condition) => {
  const cards = comparisonCards(G, condition);
  if (!cards) return false;
  const [left, right] = cards;
  return (
    left.value !== undefined &&
    right.value !== undefined &&
    compare(left.value, condition.operator, right.value)
  );
};

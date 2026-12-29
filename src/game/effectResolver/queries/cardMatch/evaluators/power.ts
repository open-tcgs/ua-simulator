import { resolveCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import { CardInstance, CardRestrictions, GameState } from '@core-types';
import { getPrintedPowerWithTemporaryBp } from '../../../../selectors/cardRuntime';
import type { CardMatchContext } from '../types';
import { compare } from '../../../compare';
import { getPower } from '../../getPower';
import { resolveDynamicBp } from '../../resolveDynamicBp';
import { logMatchFail } from '../matchLogger';

export function checkPowerRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  context: CardMatchContext = {},
): boolean {
  const { G, playerId, sourceCardId } = context;
  const comparableCurrentBP = resolveCurrentBpForRestriction(card, r, context);

  // Keep the existing evaluation order for restrictions that read current BP:
  // resolving it before dynamicBpMax is observable when BP passives are active.
  const effectiveBpMax = getEffectiveBpMax(r, G, playerId, sourceCardId);

  if (effectiveBpMax !== undefined && !compare(comparableCurrentBP, '<=', effectiveBpMax)) {
    logMatchFail(card, `bpMax (${comparableCurrentBP} > ${effectiveBpMax})`);
    return false;
  }
  if (r.bpMin !== undefined && !compare(comparableCurrentBP, '>=', r.bpMin)) {
    logMatchFail(card, `bpMin (${comparableCurrentBP} < ${r.bpMin})`);
    return false;
  }
  if (
    r.bpBelowBase !== undefined &&
    compare(comparableCurrentBP, '<', resolveCardDefinition(card).power ?? 0) !== r.bpBelowBase
  ) {
    logMatchFail(
      card,
      `bpBelowBase (expected ${r.bpBelowBase}, current ${comparableCurrentBP}, base ${resolveCardDefinition(card).power})`,
    );
    return false;
  }
  if (!checkStatComparisons(card, r, context)) return false;
  return checkBasePowerRestrictions(card, r);
}

function needsCurrentBpRestriction(r: CardRestrictions): boolean {
  return (
    r.bpMax !== undefined ||
    r.bpMin !== undefined ||
    r.bpBelowBase !== undefined ||
    r.dynamicBpMax !== undefined ||
    (r.statComparisons?.length ?? 0) > 0
  );
}

function resolveCurrentBpForRestriction(
  card: CardInstance,
  r: CardRestrictions,
  context: CardMatchContext,
): number {
  if (needsCurrentBpRestriction(r)) {
    return resolveComparableBp(card, 'current', context);
  }
  return getPrintedPowerWithTemporaryBp(card);
}

export function checkBasePowerRestrictions(card: CardInstance, r: CardRestrictions): boolean {
  if (r.baseBpMax !== undefined && (resolveCardDefinition(card).power ?? 0) > r.baseBpMax) {
    logMatchFail(card, `baseBpMax (${resolveCardDefinition(card).power} > ${r.baseBpMax})`);
    return false;
  }
  if (r.baseBpMin !== undefined && (resolveCardDefinition(card).power ?? 0) < r.baseBpMin) {
    logMatchFail(card, `baseBpMin (${resolveCardDefinition(card).power} < ${r.baseBpMin})`);
    return false;
  }
  return true;
}

export function checkStatComparisons(
  card: CardInstance,
  r: CardRestrictions,
  context: CardMatchContext,
): boolean {
  for (const comparison of r.statComparisons ?? []) {
    const left = resolveComparableBp(card, 'current', context);
    const right = resolveComparableBp(card, comparison.value, context);

    if (!compare(left, comparison.op, right)) {
      logMatchFail(card, `statComparisons (${comparison.stat}: ${left} ${comparison.op} ${right})`);
      return false;
    }
  }
  return true;
}

export function resolveComparableBp(
  card: CardInstance,
  basisOrValue: 'base' | 'current' | number,
  context: CardMatchContext,
): number {
  if (typeof basisOrValue === 'number') return basisOrValue;
  if (basisOrValue === 'base') return resolveCardDefinition(card).power ?? 0;
  if (context.effectivePower !== undefined) return context.effectivePower;

  if (!context.G) {
    return getPrintedPowerWithTemporaryBp(card);
  }

  // The matching player controls the ability, not necessarily the candidate
  // or the current turn. Infer ownership and pass turn identity separately.
  return getPower(card, context.G, undefined, context.turnPlayerId);
}

export function getEffectiveBpMax(
  r: CardRestrictions,
  G?: GameState,
  playerId?: string,
  sourceCardId?: string,
): number | undefined {
  let effectiveBpMax = r.bpMax;
  if (r.dynamicBpMax && G && playerId) {
    const dynamicMax = resolveDynamicBp(G, playerId, r.dynamicBpMax, sourceCardId);
    effectiveBpMax =
      effectiveBpMax !== undefined ? Math.min(effectiveBpMax, dynamicMax) : dynamicMax;
  }
  return effectiveBpMax;
}

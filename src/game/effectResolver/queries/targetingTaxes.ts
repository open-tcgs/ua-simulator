import type { AbilityCost } from '../../../types/abilities/cost/schema';
import type { EffectAction } from '../../../types/actions/publicTypes';
import type { GameState } from '../../../types/gameState/state';
import type { TargetingTax } from '../../../types/gameState/resolution/targetingTax';
import { getValidRestCostTargets, restCostEvent } from './restTargetCost';
import { canAffordCost } from './canAffordCost';
import { findCardById } from './findCardById';
import { evaluateProtectionRulesForTarget } from './isTargetProtected';
import { getPlayerField } from './getPlayerField';
import { matchesHandToSidelineRestrictions } from './handToSidelineEnergy';
import { validTargetingTaxCount } from '../../../types/abilities/cost/sidelineCount';
import { TriggerContext } from '../types';
import { hasActionField, TargetAction } from './actionLike';
import { isInteractiveAction } from '../logic/interactiveActions';
import { isOwnerChosenMove } from './isOwnerChosenMove';
import { getProtectionOperationContext } from './getProtectionOperationContext';

type TaxContext = {
  sourceCardId?: string;
  playerId: string;
  turnPlayerId?: string;
  context?: TriggerContext;
  action?: EffectAction;
};

function stableStringify(value: unknown): string {
  if (!value || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}

function taxKey(tax: TargetingTax): string {
  return stableStringify({
    cardId: tax.cardId,
    cost: tax.tax.cost,
    conditions: tax.tax.conditions,
    restrictions: tax.tax.restrictions,
  });
}

export function dedupeTargetingTaxes(taxes: TargetingTax[]): TargetingTax[] {
  const seen = new Set<string>();
  return taxes.filter((tax) => {
    const key = taxKey(tax);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function getTargetingTaxesForCard(
  G: GameState,
  targetId: string,
  { sourceCardId, playerId, turnPlayerId, context, action }: TaxContext,
  operationType: 'choose' | 'snipe' = 'choose',
): TargetingTax[] {
  const targetCard = findCardById(G, targetId);
  if (!targetCard) return [];
  const operation =
    action && sourceCardId
      ? getProtectionOperationContext(G, action, sourceCardId, playerId, context)
      : undefined;
  const matchedRules = evaluateProtectionRulesForTarget(
    G,
    targetCard,
    sourceCardId,
    playerId,
    'tax',
    operationType,
    undefined,
    'ability',
    turnPlayerId ?? context?.turnPlayerId,
    undefined,
    undefined,
    operation,
  );
  const applicableRules = isOwnerChosenMove(G, action, playerId, targetId)
    ? matchedRules.filter((rule) => rule.actions?.includes('all'))
    : matchedRules;
  return dedupeTargetingTaxes(
    applicableRules.map((rule) => ({
      cardId: targetId,
      tax: {
        cost: (rule.enforcement?.mode === 'tax' ? rule.enforcement.cost : {}) || {},
        conditions: rule.conditions,
        restrictions: rule.sourceRestrictions,
      },
    })),
  );
}

export function getTargetingTaxesForTargets(
  G: GameState,
  targetIds: string[],
  context: TaxContext,
  paidTaxCardIds: string[] = [],
): TargetingTax[] {
  return dedupeTargetingTaxes(
    targetIds.flatMap((targetId) =>
      paidTaxCardIds.includes(targetId) ? [] : getTargetingTaxesForCard(G, targetId, context),
    ),
  );
}

// A rest tax is imposed by the protected card. The choosing character can
// itself pay, unlike an ordinary restTarget cost which excludes its source.
export function taxPaymentSource(tax: TargetingTax, sourceCardId: string): string {
  return tax.tax.cost?.restTarget ? tax.cardId : sourceCardId;
}

export function canAffordTargetingTaxes(
  G: GameState,
  taxes: TargetingTax[],
  context: TaxContext,
): boolean {
  if (!taxes.length) return true;
  if (taxes.some(({ tax }) => !isSupportedTargetingTaxCost(tax.cost))) return false;
  const ap = taxes.reduce((total, { tax }) => total + (tax.cost?.ap ?? 0), 0);
  if (getPlayerField(G, context.playerId).apAvailable < ap) return false;
  return canFinishPayments(G, taxes, context, []);
}

export function getTaxPaymentTargets(
  G: GameState,
  playerId: string,
  sourceCardId: string,
  tax: TargetingTax,
): string[] | undefined {
  const cost = tax.tax.cost;
  if (cost?.restTarget) {
    return getValidRestCostTargets(
      G,
      getPlayerField(G, playerId),
      cost,
      taxPaymentSource(tax, sourceCardId),
      [],
      'targetingTax',
    );
  }
  if (!cost?.placeFromHandToSideline && !cost?.discardRestrictions) return undefined;
  return eligibleTaxHand(G, playerId, sourceCardId, cost);
}

function eligibleTaxHand(
  G: GameState,
  playerId: string,
  sourceCardId: string,
  cost: AbilityCost,
): string[] {
  return getPlayerField(G, playerId)
    .hand.filter(
      (card) =>
        card.gameCardId !== sourceCardId &&
        matchesHandToSidelineRestrictions(
          G,
          card,
          cost.discardRestrictions,
          sourceCardId,
          playerId,
        ),
    )
    .map((card) => card.gameCardId);
}

// Keep admission fail-closed until other cost resources have reservation semantics.
function isSupportedTargetingTaxCost(cost: AbilityCost | undefined): boolean {
  if (!cost) return true;
  if (cost.restTarget) {
    // A single prompt selects one payer. Composite and grouped rest costs
    // would need separate selection and reservation rules.
    return (
      !cost.restTarget.targetGroups &&
      Object.entries(cost).every(([key, value]) => value === undefined || key === 'restTarget')
    );
  }
  const supportedKeys = new Set([
    'ap',
    'placeFromHandToSideline',
    'discardRestrictions',
    'sidelineCount',
  ]);
  if (!validTargetingTaxCount(cost)) return false;
  return Object.entries(cost).every(
    ([key, value]) => value === undefined || supportedKeys.has(key),
  );
}

function getTaxSlots(
  G: GameState,
  entry: TargetingTax,
  context: TaxContext,
  fixed: string[] = [],
): string[][] {
  const ids = getTaxPaymentTargets(G, context.playerId, context.sourceCardId ?? '', entry);
  if (!ids) return [];
  return Array.from({ length: entry.tax.cost?.sidelineCount ?? 1 }, (_, i) =>
    fixed[i] === undefined ? ids : ids.filter((id) => id === fixed[i]),
  );
}

// Project only the resources and history used by the next eligibility query.
// Never mutate the live field, record a real payment or execute triggers here.
function afterPayment(
  G: GameState,
  playerId: string,
  entry: TargetingTax,
  ids: string[],
): GameState {
  const field = getPlayerField(G, playerId);
  const key = playerId === G.playerId ? 'playerField' : 'playerTwoField';
  const cost = entry.tax.cost;
  if (!cost?.restTarget) {
    const paid = new Set(ids);
    const projected = {
      ...field,
      apAvailable: field.apAvailable - (cost?.ap ?? 0),
      hand: field.hand.filter((card) => !paid.has(card.gameCardId)),
      sidelined: [...field.sidelined, ...field.hand.filter((card) => paid.has(card.gameCardId))],
    };
    return { ...G, [key]: projected };
  }

  const id = ids[0]!;
  const zone = field.frontLine.some((card) => card.gameCardId === id) ? 'frontLine' : 'energyLine';
  const line = field[zone].map((card) =>
    card.gameCardId === id ? { ...card, restForDuration: 1 } : card,
  );
  const event = restCostEvent(G, id, entry.cardId, playerId, 'targetingTax');
  return {
    ...G,
    [key]: { ...field, [zone]: line },
    turnHistory: { ...G.turnHistory, events: [...G.turnHistory.events, event] },
  };
}

// Each multi-card hand cost has one restriction set. Enumerate combinations
// once, keeping any choices the player already made.
function* paymentOptions(
  ids: string[],
  count: number,
  chosen: string[],
  start = 0,
): Generator<string[]> {
  if (chosen.length === count) {
    yield chosen;
    return;
  }
  for (let i = start; i <= ids.length - (count - chosen.length); i++) {
    yield* paymentOptions(ids, count, [...chosen, ids[i]!], i + 1);
  }
}

function canFinishPayments(
  G: GameState,
  taxes: TargetingTax[],
  context: TaxContext,
  selected: string[],
): boolean {
  const failed = new Set<string>();
  function visit(state: GameState, index: number, paid: string[]): boolean {
    const fixed = index === 0 ? selected : [];
    // Once no rest costs remain, the ordinary distinct-hand matching suffices.
    if (index === taxes.length - 1 || !taxes.slice(index).some((t) => t.tax.cost?.restTarget)) {
      const slots = taxes
        .slice(index)
        .flatMap((entry, i) => getTaxSlots(state, entry, context, i === 0 ? fixed : []));
      return canAssignDistinctCards(slots);
    }

    const key = JSON.stringify([index, [...paid].sort()]);
    if (failed.has(key)) return false;
    const entry = taxes[index]!;
    const slots = getTaxSlots(state, entry, context);
    const candidates = slots[0] ?? [];
    if (fixed.length > slots.length || fixed.some((id) => !candidates.includes(id))) return false;
    const remaining = candidates.filter((id) => !fixed.includes(id));
    for (const ids of paymentOptions(remaining, slots.length, fixed)) {
      const next = afterPayment(state, context.playerId, entry, ids);
      if (visit(next, index + 1, [...paid, ...ids])) return true;
    }
    failed.add(key);
    return false;
  }
  return visit(G, 0, []);
}

export function getPendingTaxChoices(
  G: GameState,
  playerId: string,
  sourceCardId: string,
): string[] | undefined {
  const { targets: selected = [], unpaidTaxes: taxes } = G.activeResolution ?? {};
  if (!taxes?.length) return;
  const candidates = getTaxPaymentTargets(G, playerId, sourceCardId, taxes[0]!);
  if (!candidates || taxes.length === 1) return candidates;
  const fixed = (taxes[0]!.tax.cost?.sidelineCount ?? 1) > 1 ? selected : [];
  return candidates.filter(
    (id) =>
      fixed.includes(id) || canFinishPayments(G, taxes, { playerId, sourceCardId }, [...fixed, id]),
  );
}

export function canConfirmTaxPayment(
  G: GameState,
  pending: Pick<GameState['pendingAbilities'][number], 'playerId' | 'sourceCardId'>,
): boolean {
  const { targets = [], unpaidTaxes: taxes } = G.activeResolution ?? {};
  if (!taxes?.length || !canAffordTargetingTaxes(G, taxes, pending)) return false;
  const current = taxes[0]!;
  if (targets.length !== getTaxSlots(G, current, pending).length) return false;
  const source = taxPaymentSource(current, pending.sourceCardId);
  if (!canAffordCost(G, current.tax.cost ?? {}, source, pending.playerId, targets, 'targetingTax'))
    return false;
  return canFinishPayments(G, taxes, pending, targets);
}

function canAssignDistinctCards(slots: string[][]): boolean {
  const assigned = new Map<string, number>();
  const assign = (slot: number, seen: Set<string>): boolean => {
    for (const cardId of slots[slot]) {
      if (seen.has(cardId)) continue;
      seen.add(cardId);
      const previousSlot = assigned.get(cardId);
      if (previousSlot === undefined || assign(previousSlot, seen)) {
        assigned.set(cardId, slot);
        return true;
      }
    }
    return false;
  };
  return slots.every((_, slot) => assign(slot, new Set()));
}

export function isTaxChoiceAction(action: EffectAction): action is TargetAction {
  if (!hasActionField(action, 'target')) return false;
  return (
    isInteractiveAction(action) &&
    (action.target === 'choice' ||
      action.target === 'opponentChoice' ||
      action.target === 'opponentDecision')
  );
}

export function filterTargetsByTargetingTax(
  G: GameState,
  action: TargetAction,
  targetIds: string[],
  context: TaxContext,
  currentSelection: string[] = [],
): string[] {
  if (!isTaxChoiceAction(action)) return targetIds;
  const active = G.activeResolution;
  const paidTaxCardIds =
    context.sourceCardId &&
    active?.sourceCardId === context.sourceCardId &&
    active.playerId === context.playerId
      ? active.paidTaxCardIds
      : undefined;
  return targetIds.filter((targetId) =>
    canAffordTargetingTaxes(
      G,
      getTargetingTaxesForTargets(
        G,
        [...currentSelection, targetId],
        { ...context, action },
        paidTaxCardIds,
      ),
      context,
    ),
  );
}

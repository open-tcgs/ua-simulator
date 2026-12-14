import type { CardAbility, CardInstance, EffectAction, GameState } from '@core-types';
import type { SavedBpReference } from '../../../types/gameState/resolution/bpReference';
import type { ResolutionResult } from '../types';
import { findCardById } from '../queries/findCardById';
import { fieldEffectSources, liveEffectAbilities } from '../queries/liveEffectProviders';
import { getOperationFieldEffects } from '../operationFieldEffects';
import { matchesBpReference } from '../queries/matchesBpReference';
import { hasActionField } from '../queries/actionLike';
import { reviseResolutionDecision } from './resolutionDecision';

function getReferenceKey(action: EffectAction): string | undefined {
  const config = hasActionField(action, 'restrictions')
    ? action.restrictions?.dynamicBpMax
    : undefined;
  return config && 'source' in config && config.source === 'savedBpReference'
    ? config.resultKey
    : undefined;
}

function getPendingReference(G: GameState, resultKey: string | undefined) {
  const active = G.activeResolution;
  const reference = resultKey ? active?.savedBpReferences?.[resultKey] : undefined;
  if (!active || !resultKey || !reference || reference.complete) return;
  return { active, resultKey, reference };
}

/** Resolver preflight, never called from the pure target-list queries. */
export function prepareBpReference(
  G: GameState,
  action: EffectAction,
  playerId: string,
): ResolutionResult | undefined {
  return prepareSavedBpReference(G, getReferenceKey(action), playerId);
}

/** Resolve explicit reference conditions before their BP comparison is evaluated. */
export function prepareBpReferenceConditions(
  G: GameState,
  action: EffectAction,
  playerId: string,
): ResolutionResult | undefined {
  for (const condition of action.conditions ?? []) {
    if (condition.type !== 'bpMin' && condition.type !== 'lastMovedCardMatch') continue;
    if (!condition.savedBpReferenceKey) continue;
    const decision = prepareSavedBpReference(G, condition.savedBpReferenceKey, playerId);
    if (decision) return decision;
  }
}

function prepareSavedBpReference(
  G: GameState,
  resultKey: string | undefined,
  playerId: string,
): ResolutionResult | undefined {
  const state = getPendingReference(G, resultKey);
  if (!state) return;
  const { active, resultKey: referenceKey, reference } = state;
  if (active.pendingBpReferenceDecision) {
    return { status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities', playerId };
  }
  const card = findCardById(G, reference.cardId);
  if (!card || reference.ownerId !== playerId) {
    reference.complete = true;
    return;
  }
  for (const entry of getReferenceModifiers(G, playerId, reference)) {
    const { modifier, modifierId } = entry;
    if (!isEligibleModifier(G, playerId, card, entry, reference)) continue;
    if (modifier.optional) {
      active.pendingBpReferenceDecision = {
        resultKey: referenceKey,
        actionIndex: active.actionIndex ?? 0,
        modifierId,
        modifierSourceCardId: entry.sourceCardId,
        amount: modifier.amount,
        playerId,
      };
      active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision);
      return { status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities', playerId };
    }
    reference.resolvedBp += modifier.amount;
    reference.decidedModifierIds.push(modifierId);
  }
  reference.complete = true;
}

type ReferenceModifier = {
  modifierId: string;
  sourceCardId: string;
  modifier: NonNullable<CardAbility['bpReferenceModifier']>;
};

function* getReferenceModifiers(
  G: GameState,
  playerId: string,
  reference: SavedBpReference,
): Iterable<ReferenceModifier> {
  for (const source of fieldEffectSources(G, playerId, ['frontLine', 'energyLine'])) {
    for (const ability of liveEffectAbilities(
      G,
      source,
      { playerId },
      {
        route: 'cardOnly',
        selectAbility: (ability) =>
          ability.timing === 'continuous' &&
          !!ability.bpReferenceModifier &&
          !reference.decidedModifierIds.includes(`${source.gameCardId}:${ability.id}`),
      },
    )) {
      if (!ability.bpReferenceModifier) continue;
      yield {
        sourceCardId: source.gameCardId,
        modifierId: `${source.gameCardId}:${ability.id}`,
        modifier: ability.bpReferenceModifier,
      };
    }
  }
  for (const effect of getOperationFieldEffects(G, 'bpReferenceModifier', playerId)) {
    yield { modifierId: effect.id, sourceCardId: effect.sourceCardId, modifier: effect };
  }
}

function isEligibleModifier(
  G: GameState,
  playerId: string,
  card: CardInstance,
  entry: ReferenceModifier,
  reference: SavedBpReference,
): boolean {
  if (reference.decidedModifierIds.includes(entry.modifierId)) return false;
  return matchesBpReference(
    G,
    card,
    reference,
    entry.modifier.referenceRestrictions,
    playerId,
    entry.sourceCardId,
  );
}

function canDecideReference(reference: SavedBpReference | undefined, modifierId: string): boolean {
  return !!reference && !reference.complete && !reference.decidedModifierIds.includes(modifierId);
}

/** Accept/decline only this reference adjustment; the owning ability continues. */
export function resolveBpReferenceDecision(
  G: GameState,
  playerId: string,
  accept: boolean,
): boolean {
  const active = G.activeResolution;
  const decision = active?.pendingBpReferenceDecision;
  if (!active || !decision || decision.playerId !== playerId) return false;
  if (active.actionIndex !== decision.actionIndex) return false;
  const reference = active.savedBpReferences?.[decision.resultKey];
  if (!reference || !canDecideReference(reference, decision.modifierId)) return false;
  if (accept) reference.resolvedBp += decision.amount;
  reference.decidedModifierIds.push(decision.modifierId);
  active.pendingBpReferenceDecision = undefined;
  active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision);
  return true;
}

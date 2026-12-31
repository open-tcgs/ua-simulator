import { optionalCardDefinition } from '../selectors/cardDefinitionResolver';
import { hasRequiredSelectionStatSum } from '../effectResolver/queries/hasRequiredSelectionStatSum';
import { GameState, SwitchStateAction, ApCard } from '@core-types';
import {
  getPower,
  findCardById,
  findCardContainer,
  resolveTargetIds,
  getPlayerField,
  getEffectiveActionValue,
  isAreaTarget,
} from '../effectResolver/queries';
import { getProtectionOperationContext } from '../effectResolver/queries/getProtectionOperationContext';
import { isAbilityApReadyBlocked } from '../effectResolver/queries/isAbilityApReadyBlocked';
import { updateApAvailable } from '../atoms';
import { ResolverContext } from '../effectResolver/types';
import { isProtectedFromAction } from '../effectResolver/queries/isProtectedFromAction';
import { isOwnerChosenMove } from '../effectResolver/queries/isOwnerChosenMove';
import { resolveTurnPhase } from '../turnPhase';
import { canReadyCard, consumePendingReadySkip } from '../effectResolver/automaticReady';
import { tryPreventOpponentRest } from '../effectResolver/mutators/preventOpponentRest';
import { commitReadyTransition } from '../effectResolver/mutators/commitReadyTransition';
import {
  appendSavedActionResultBp,
  initializeSavedActionResult,
  setSavedActionResult,
} from './saveActionResult';

function resolveSwitchState(
  G: GameState,
  action: SwitchStateAction,
  sourceCardId: string,
  playerId: string,
): SwitchStateAction['state'] | number {
  const effectiveValue = getEffectiveActionValue(G, action, sourceCardId, playerId);
  return effectiveValue === 'active' ||
    effectiveValue === 'resting' ||
    effectiveValue === 'freeze' ||
    typeof effectiveValue === 'number'
    ? effectiveValue
    : action.state;
}

export function switchStateHandler(
  G: GameState,
  action: SwitchStateAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number {
  if (action.affinityResultKey) {
    return restDeclaredAffinity(G, action, action.affinityResultKey, sourceCardId, playerId, ctx);
  }

  const effectiveState = resolveSwitchState(G, action, sourceCardId, playerId);

  // Case 1: AP State Switch
  if (action.restrictions?.name === 'AP') {
    return handleApStateSwitch(G, playerId, action, effectiveState);
  }

  // Case 2: Card State Switch
  const targetIds = resolveTargetIds(G, action, sourceCardId, playerId, ctx?.triggerContext);
  if (!hasRequiredSelectionStatSum(G, action, targetIds, playerId, sourceCardId)) {
    initializeSavedActionResult(G, action.saveRestedAs);
    return 0;
  }
  const rested = handleCardStateSwitch(
    G,
    action,
    effectiveState,
    targetIds,
    sourceCardId,
    playerId,
    ctx,
  );
  recordRestedEnergySum(G, action, effectiveState, targetIds, ctx);

  if (action.saveRestedAs) return saveRestedCards(G, action.saveRestedAs, rested, ctx);
  return targetIds.length;
}

function saveRestedCards(G: GameState, key: string, rested: string[], ctx?: ResolverContext) {
  initializeSavedActionResult(G, key);
  setSavedActionResult(G, key, rested);
  for (const id of rested) {
    const card = findCardById(G, id);
    const owner = findCardContainer(G, id);
    if (card && owner)
      appendSavedActionResultBp(
        G,
        key,
        id,
        getPower(card, G, owner.playerId, ctx?.triggerContext?.turnPlayerId),
      );
  }
  return rested.length;
}

function restDeclaredAffinity(
  G: GameState,
  action: SwitchStateAction,
  affinityKey: string,
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): number {
  setSavedActionResult(G, action.resultKey, []);
  const affinity = G.activeResolution?.savedAffinityResults?.[affinityKey];
  if (!affinity) return 0;

  const matchingAction = { ...action, restrictions: { ...action.restrictions, affinity } };
  const ids = resolveTargetIds(G, matchingAction, sourceCardId, playerId, ctx?.triggerContext);
  if (!hasRequiredSelectionStatSum(G, action, ids, playerId, sourceCardId)) return 0;

  const eventStart = G.turnHistory.events.length;
  handleCardStateSwitch(G, matchingAction, 'resting', ids, sourceCardId, playerId, ctx);
  const restedIds = G.turnHistory.events
    .slice(eventStart)
    .flatMap((event) => (event.type === 'cardRested' ? [event.cardId] : []));
  setSavedActionResult(G, action.resultKey, restedIds);
  return restedIds.length;
}

function recordRestedEnergySum(
  G: GameState,
  action: SwitchStateAction,
  effectiveState: SwitchStateAction['state'] | number | undefined,
  targetIds: string[],
  ctx?: ResolverContext,
) {
  if (effectiveState !== 'resting' || action.target !== 'choice' || !ctx?.triggerContext) {
    return;
  }

  const energySum = targetIds.reduce((sum, id) => {
    const card = findCardById(G, id);
    return sum + (optionalCardDefinition(card)?.requiredEnergy ?? 0);
  }, 0);

  ctx.triggerContext.accumulatedValues = {
    ...ctx.triggerContext.accumulatedValues,
    energySum: (ctx.triggerContext.accumulatedValues?.energySum ?? 0) + energySum,
  };
}

function handleApStateSwitch(
  G: GameState,
  playerId: string,
  action: SwitchStateAction,
  effectiveState: SwitchStateAction['state'] | number | undefined,
): number {
  const isRecover = effectiveState === 'active';
  if (isRecover && isAbilityApReadyBlocked(G, playerId)) return 0;
  const field = getPlayerField(G, playerId);
  if (action.target === 'all') {
    field.apLine.forEach((ap: ApCard) => {
      if (ap.isAvailable) ap.isUsed = !isRecover;
    });
    updateApAvailable(field);
    return field.apLine.length;
  }

  const count = action.count || 1;
  let modified = 0;
  for (const ap of field.apLine as ApCard[]) {
    if (ap.isAvailable && ap.isUsed === isRecover && modified < count) {
      ap.isUsed = !isRecover;
      modified++;
    }
  }
  updateApAvailable(field);
  return modified;
}

function handleCardStateSwitch(
  G: GameState,
  action: SwitchStateAction,
  effectiveState: SwitchStateAction['state'] | number | undefined,
  targetIds: string[],
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
) {
  const isArea = isAreaTarget(action.target);
  const rested: string[] = [];
  targetIds.forEach((id) => {
    const card = findCardById(G, id);
    if (
      card &&
      isProtectedFromAction(
        G,
        card,
        'switchState',
        playerId,
        undefined,
        isArea || isOwnerChosenMove(G, action, playerId, id),
        undefined,
        sourceCardId,
        getProtectionOperationContext(G, action, sourceCardId, playerId, ctx?.triggerContext),
      )
    ) {
      return;
    }
    const active = card?.restForDuration === 0;
    handleSingleCardStateSwitch(G, id, effectiveState, sourceCardId, playerId, ctx);
    if (active && card && card.restForDuration > 0) rested.push(id);
  });
  return rested;
}

function calculateNewDuration(
  current: number,
  value: SwitchStateAction['state'] | number | undefined,
): number {
  if (value === 'active') return Math.max(0, current - 1);
  if (value === 'freeze') return Math.max(current, 2);
  if (typeof value === 'number') return value;
  // Default to "resting" (value: 1) for strings like 'resting' or other truthy non-active/freeze values
  return Math.max(current, 1);
}

function handleSingleCardStateSwitch(
  G: GameState,
  cardId: string,
  value: SwitchStateAction['state'] | number | undefined,
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
) {
  const card = findCardById(G, cardId);
  if (!card) return;
  const owner = findCardContainer(G, cardId);
  if (owner && tryPreventOpponentRest(G, card, value, owner.playerId, playerId, sourceCardId))
    return;
  if (owner && isReadyOperationBlocked(G, card, value, owner.playerId, playerId)) return;

  const wasResting = card.restForDuration > 0;
  commitReadyTransition(G, card, calculateNewDuration(card.restForDuration, value), {
    cardId: sourceCardId,
    playerId,
  });
  const isNowResting = card.restForDuration > 0;

  if (!wasResting && isNowResting) {
    G.turnHistory.events.push({
      type: 'cardRested',
      phase: resolveTurnPhase(G),
      cardId,
      causeCardId: sourceCardId,
      playerId,
      reason: 'ability',
      zoneChangeCause: buildAbilityRestCause(sourceCardId, playerId, ctx),
    });
  }
}

function isReadyOperationBlocked(
  G: GameState,
  card: NonNullable<ReturnType<typeof findCardById>>,
  value: SwitchStateAction['state'] | number | undefined,
  ownerId: string,
  actorId: string,
): boolean {
  if (value !== 'active' && value !== 0) return false;
  return (
    (card.restForDuration > 0 && consumePendingReadySkip(G, card.gameCardId, ownerId)) ||
    !canReadyCard(G, card, ownerId, actorId)
  );
}

function buildAbilityRestCause(sourceCardId: string, playerId: string, ctx?: ResolverContext) {
  return {
    category: 'ability' as const,
    sourceCardId,
    sourcePlayerId: ctx?.resolvingPlayerId ?? playerId,
    sourceAbilityId: ctx?.triggerContext?.specificAbilityId,
  };
}

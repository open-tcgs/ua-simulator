import type { GameState } from '../types/gameState/state';
import type { CardsUnder } from '../types/card/publicTypes';
import type { TriggerContext } from './effectResolver/types';
import type { CardAbility, EffectAction } from '../types/actions/publicTypes';

function isPrivate(card: CardsUnder): boolean {
  return card.visibility === 'private' || card.visibility === 'hidden';
}

function hasPrivateCards(cards: CardsUnder[]): boolean {
  return cards.some((card) => isPrivate(card) || hasPrivateCards(card.cardsUnder ?? []));
}

function shouldRedact(
  context: TriggerContext | undefined,
  ownerId: string | undefined,
  viewerId: string | null,
): boolean {
  if (!context || (context.previousPlayerId ?? ownerId) === viewerId) return false;
  return hasPrivateProvenance(context);
}

function hasPrivateProvenance(context: TriggerContext): boolean {
  const previous = context.triggeringCardPreviousState;
  return !!(
    previous?.privateUnderCardIds?.length ||
    context.priorHiddenAttachedCards?.length ||
    hasPrivateCards(previous?.cardsUnder ?? [])
  );
}

function publicCards(cards: CardsUnder[]): CardsUnder[] {
  return cards
    .filter((card) => !isPrivate(card))
    .map((card) => ({
      ...card,
      cardsUnder: publicCards(card.cardsUnder ?? []),
    }));
}

function redactContext(context: TriggerContext): void {
  if (context.triggeringCardPreviousState) {
    context.triggeringCardPreviousState.privateUnderCardIds = undefined;
    context.triggeringCardPreviousState.cardsUnder = publicCards(
      context.triggeringCardPreviousState.cardsUnder ?? [],
    );
  }
  context.priorHiddenAttachedCards = undefined;
}

/** Only the projection loses private departure provenance; authoritative rules keep it. */
export function redactPrivateDepartureState(G: GameState, viewerId: string | null): GameState {
  const queued = queuedAbilities(G);
  const hideActive = shouldRedact(
    G.activeResolution?.context,
    G.activeResolution?.playerId,
    viewerId,
  );
  const hideQueued = queued.some((pending) =>
    shouldRedact(pending.context, pending.playerId, viewerId),
  );
  const view = omitReturnDeparture(G);
  if (!hideActive && !hideQueued) return view;

  const projected = structuredClone(view);
  const privateIds = privateDepartureIds(G.activeResolution?.context);
  // Active and queued resolutions may share their context/ability objects.
  redactQueuedContexts(projected, viewerId);
  const active = projected.activeResolution;
  if (active?.context && hideActive) {
    redactDepartedAttachments(projected, active.context);
    redactActiveChoices(active, privateIds);
    redactContext(active.context);
  }
  return projected;
}

function omitReturnDeparture(G: GameState): GameState {
  if (!G.activeResolution?.lastReturnedCardDeparture) return G;
  const activeResolution = { ...G.activeResolution };
  delete activeResolution.lastReturnedCardDeparture;
  return { ...G, activeResolution };
}

function redactActiveChoices(
  active: NonNullable<GameState['activeResolution']>,
  privateIds: Set<string>,
): void {
  active.targets = active.targets?.filter((id) => !privateIds.has(id));
  active.selectedTargets = active.selectedTargets?.filter((id) => !privateIds.has(id));
  active.validTargets = active.validTargets?.filter((id) => !privateIds.has(id));
  active.targetHistory = active.targetHistory?.map((ids) =>
    ids.filter((id) => !privateIds.has(id)),
  );
  active.revealedCards = active.revealedCards?.filter((card) => !privateIds.has(card.gameCardId));
  if (active.ability) redactAbilityChoices(active.ability, privateIds);
  active.pendingActions?.forEach((action) => redactActionChoices(action, privateIds));
}

function queuedAbilities(G: GameState) {
  const followUp = G.combatState.impactFollowUp;
  return [
    ...G.pendingAbilities,
    ...G.triggerBuffer,
    ...(G.suspendedTriggerBuffer?.triggers ?? []),
    ...(followUp?.phase === 'beforeImpact' ? [...followUp.ordered, ...followUp.buffered] : []),
  ];
}

function redactQueuedContexts(G: GameState, viewerId: string | null): void {
  const redactions = queuedAbilities(G)
    .filter((pending) => shouldRedact(pending.context, pending.playerId, viewerId))
    .map((pending) => ({ pending, privateIds: privateDepartureIds(pending.context) }));
  for (const { pending, privateIds } of redactions) {
    if (pending.context) {
      redactDepartedAttachments(G, pending.context);
      redactAbilityChoices(pending.ability, privateIds);
      redactContext(pending.context);
    }
  }
}

function redactActionChoices(action: EffectAction, privateIds: Set<string>): void {
  if ('validTargets' in action)
    action.validTargets = action.validTargets?.filter((id) => !privateIds.has(id));
  if ('chosenTargets' in action)
    action.chosenTargets = action.chosenTargets?.filter((id) => !privateIds.has(id));
}

function redactAbilityChoices(ability: CardAbility, privateIds: Set<string>): void {
  ability.actions.forEach((action) => redactActionChoices(action, privateIds));
  ability.choices?.forEach((choice) =>
    choice.actions.forEach((action) => redactActionChoices(action, privateIds)),
  );
}

function privateDepartureIds(context?: TriggerContext): Set<string> {
  const ids = new Set(context?.triggeringCardPreviousState?.privateUnderCardIds ?? []);
  const visit = (cards: CardsUnder[], privateParent = false): void => {
    for (const card of cards) {
      const hidden = privateParent || isPrivate(card);
      if (hidden) ids.add(card.gameCardId);
      visit(card.cardsUnder ?? [], hidden);
    }
  };
  visit(context?.triggeringCardPreviousState?.cardsUnder ?? []);
  visit(context?.priorHiddenAttachedCards ?? [], true);
  return ids;
}

function redactDepartedAttachments(G: GameState, context: TriggerContext): void {
  for (const field of [G.playerField, G.playerTwoField]) {
    const host = field.sidelined.find((card) => card.gameCardId === context.triggeringCardId);
    if (host?.cardsUnder) host.cardsUnder = publicCards(host.cardsUnder);
  }
}

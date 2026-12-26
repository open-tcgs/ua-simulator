import { getAllAbilities } from '../selectors/cardRuntime';
import { GameState, TriggerAbilityAction, AbilityTiming } from '@core-types';
import {
  triggerAbilities,
  triggerSourceAbility,
} from '../effectResolver/logic/triggerAbility/triggerAbilities';
import { activateBorrowedAbilities } from '../effectResolver/logic/triggerAbility/processCardTriggers';
import type { ResolverContext, TriggerContext } from '../effectResolver/types';
import {
  findCardById,
  getAttacker,
  getValidTargetsForAction,
  resolveTargetIds,
} from '../effectResolver/queries';

function resolveTriggerTargetId(
  G: GameState,
  action: TriggerAbilityAction,
  sourceCardId: string,
  playerId: string,
): string | undefined {
  const targetIds = resolveTargetIds(G, action, sourceCardId, playerId);
  if (targetIds.length > 0) {
    return targetIds[0];
  }
  return action.target === 'lastMovedCard' ? undefined : sourceCardId;
}

function resolveAbilityTiming(
  G: GameState,
  action: TriggerAbilityAction,
  targetCardId: string,
): AbilityTiming {
  if (action.abilityTiming) {
    return action.abilityTiming;
  }

  if (action.abilityId) {
    const abilityId = action.abilityId;
    const targetCard = findCardById(G, targetCardId);
    const abilities = targetCard ? getAllAbilities(targetCard, G) : [];
    const matchedAbility = abilities.find(
      (ability) => ability.id === abilityId || ability.id.startsWith(abilityId),
    );
    if (matchedAbility) {
      return matchedAbility.timing;
    }
  }

  return 'onPlayed';
}

function activateAsAttacker(
  G: GameState,
  action: TriggerAbilityAction,
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): void {
  if (ctx?.sourceTiming !== 'onAttack' || ctx.triggerContext?.triggeringCardId !== sourceCardId)
    return;
  const borrower = getAttacker(G);
  if (G.combatState.attackerId !== playerId || borrower?.gameCardId !== sourceCardId) return;

  const donor = findChosenDonor(G, action, sourceCardId, playerId, ctx.triggerContext);
  if (donor)
    activateBorrowedAbilities(G, borrower, donor, playerId, 'onAttack', ctx.triggerContext);
}

function activateAsMainSource(
  G: GameState,
  action: TriggerAbilityAction,
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): void {
  if (ctx?.sourceTiming !== 'activateMain' || G.activeResolution?.sourceCardId !== sourceCardId)
    return;
  const borrower = findCardById(G, sourceCardId);
  if (!borrower) return;
  const context = { playerId, turnPlayerId: ctx.triggerContext?.turnPlayerId ?? playerId };
  const donor = findChosenDonor(G, action, sourceCardId, playerId, context);
  if (donor) activateBorrowedAbilities(G, borrower, donor, playerId, 'onPlayed', context);
}

function findChosenDonor(
  G: GameState,
  action: TriggerAbilityAction,
  sourceCardId: string,
  playerId: string,
  context: TriggerContext,
) {
  const chosen = action.chosenTargets;
  if (chosen?.length !== 1 || (action.abilityTiming === 'onAttack' && chosen[0] === sourceCardId))
    return;
  const [donorId] = chosen;
  const targets = getValidTargetsForAction(G, action, playerId, sourceCardId, context);
  if (targets.includes(donorId)) return findCardById(G, donorId);
}

function getReturnedCardDeparture(
  G: GameState,
  cardId: string,
  sourceCardId: string,
  playerId: string,
): TriggerContext | undefined {
  const departure = G.activeResolution?.lastReturnedCardDeparture;
  if (
    !departure ||
    departure.context.triggeringCardId !== cardId ||
    departure.context.causeCardId !== sourceCardId ||
    departure.context.playerId !== playerId
  )
    return undefined;

  return hasUnchangedHandReturn(G, cardId, departure.movementIndex) ? departure.context : undefined;
}

function hasUnchangedHandReturn(G: GameState, cardId: string, movementIndex: number): boolean {
  const events = G.turnHistory.events;
  const movement = events[movementIndex];
  if (movement?.type !== 'movedToZone' || movement.cardId !== cardId || movement.to !== 'hand')
    return false;

  // Rule moves do not replace lastMovedCardId, but still invalidate this departure.
  return !events
    .slice(movementIndex + 1)
    .some(
      (event) =>
        (event.type === 'movedToZone' || event.type === 'sidelined') && event.cardId === cardId,
    );
}

export const triggerAbilityHandler = (
  G: GameState,
  action: TriggerAbilityAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number => {
  if (action.asSource) {
    if (action.abilityTiming === 'onPlayed')
      activateAsMainSource(G, action, sourceCardId, playerId, ctx);
    else activateAsAttacker(G, action, sourceCardId, playerId, ctx);
    return 0;
  }
  const targetCardId = resolveTriggerTargetId(G, action, sourceCardId, playerId);
  if (!targetCardId) return 0;
  const timing = resolveAbilityTiming(G, action, targetCardId);
  const departure =
    action.target === 'lastMovedCard' && timing === 'onSidelined'
      ? getReturnedCardDeparture(G, targetCardId, sourceCardId, playerId)
      : undefined;
  const context = {
    ...departure,
    playerId,
    sourceCardId: targetCardId,
    restrictToSource: true,
    specificAbilityId: action.abilityId,
  };

  // If we are already in a resolution phase, we must queue the new ability
  // instead of allowing it to resolve immediately, even if it's non-interactive.
  const fnToPass = G.activeResolution ? undefined : ctx;
  if (timing === 'onSidelined') {
    triggerSourceAbility(G, timing, context, fnToPass);
  } else {
    triggerAbilities(G, timing, context, fnToPass);
  }
  return 0; // Usually doesn't return a count
};

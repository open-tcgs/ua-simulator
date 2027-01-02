import type { EffectAction, GameState, PendingAbility, PlaceUnderAction } from '@core-types';
import { recordSuccessfulSavedMove } from '../../../actions/saveActionResult';
import { markAbilityUsed } from '../../mutators/markAbilityUsed';
import { isNamedAbilityUsed } from '../../queries/isNamedAbilityUsed';
import { findCardContainer } from '../../queries/findCardContainer';

function isRaidAttachment(action?: EffectAction): boolean {
  return action?.type === 'placeUnder' && action.destinationTarget === 'triggeringCard';
}

function hasOptionalNamedUse({ ability, originalCost }: PendingAbility): boolean {
  return (
    ability.optional === true &&
    !!ability.namedOPT &&
    !ability.namedTurnLimit &&
    !ability.cost &&
    !originalCost &&
    !ability.optionalFallback &&
    !ability.choices?.length
  );
}

function observesCompletedRaid({ ability, context, sourceCardId }: PendingAbility): boolean {
  return (
    ability.timing === 'onPlayed' &&
    !!context?.completedRaidCardId &&
    context.completedRaidCardId === context.triggeringCardId &&
    context.completedRaidCardId !== sourceCardId
  );
}

export function defersOptionalRaidAttachmentUse(pending: PendingAbility): boolean {
  return (
    hasOptionalNamedUse(pending) &&
    observesCompletedRaid(pending) &&
    isRaidAttachment(pending.ability.actions[0])
  );
}

function getActiveRaidAttachmentObserver(G: GameState): PendingAbility | undefined {
  const [pending] = G.pendingAbilities;
  const active = G.activeResolution;
  if (
    pending &&
    active?.sourceCardId === pending.sourceCardId &&
    active?.ability?.id === pending.ability.id &&
    defersOptionalRaidAttachmentUse(pending)
  ) {
    return pending;
  }
}

/** Spend the named use once a card actually reaches the triggering Raid stack. */
function commitOptionalRaidAttachmentUse(
  G: GameState,
  action: PlaceUnderAction,
  cardId: string,
): void {
  if (!isRaidAttachment(action)) return;

  const pending = getActiveRaidAttachmentObserver(G);
  if (!pending) return;

  const attachment = findCardContainer(G, cardId);
  if (attachment?.parentCardId !== pending.context?.completedRaidCardId) return;

  const key = pending.ability.namedOPT;
  if (key && !isNamedAbilityUsed(G, pending.playerId, key)) {
    markAbilityUsed(G, pending.ability, pending.playerId);
  }
}
/** Keeps initial and resumed placeUnder moves on the same commit path. */
export function recordSuccessfulAttachmentMove(
  G: GameState,
  action: PlaceUnderAction,
  cardId: string,
  eventStart: number,
): boolean {
  const attached = recordSuccessfulSavedMove(G, action.saveResultAs, cardId, 'under', eventStart);
  if (attached) commitOptionalRaidAttachmentUse(G, action, cardId);
  return attached;
}

import type { PendingAbility } from '@core-types';

function hasOptionalNamedUse({ ability, originalCost }: PendingAbility): boolean {
  return (
    ability.optional === true &&
    !!ability.namedOPT &&
    !ability.namedTurnLimit &&
    !ability.cost &&
    !originalCost &&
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

/** An optional Raid attachment spends its use on acceptance or on the chosen card. */
export function optionalRaidAttachmentUse(
  pending: PendingAbility,
): 'accept' | 'target' | undefined {
  if (!hasOptionalNamedUse(pending) || !observesCompletedRaid(pending)) return;

  const [attachment] = pending.ability.actions;
  if (attachment?.type !== 'placeUnder' || attachment.destinationTarget !== 'triggeringCard') {
    return;
  }

  if (attachment.target === 'choice') return 'target';
  if (attachment.sourceTarget === 'self') return 'accept';
}

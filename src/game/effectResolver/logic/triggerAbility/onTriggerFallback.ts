import { CardAbility, CardInstance, GameState } from '@core-types';
import { getPlayerField, findCardContainer } from '../../queries';
import { isHandBound } from '../isHandBound';
import { recordPublicReveal } from '../../mutators/recordPublicReveal';
import { settleUnclaimedLifeCard } from '../../../movement/life';

/**
 * Fallback for onTrigger (Life damage): if a source card wasn't moved by any ability,
 * move it to hand (if hand-bound) or sidelined.
 * Returns whether a staged Life card was moved to the sideline.
 */
export function handleOnTriggerFallback(
  G: GameState,
  card: CardInstance,
  playerId: string,
  relevantAbilities: CardAbility[],
): boolean {
  const targetField = getPlayerField(G, playerId);
  const existing = findCardContainer(G, card.gameCardId);
  const isStaged = existing?.zone === 'resolution';

  // If it was already placed on the field/hand/etc outside of resolution, we don't need a fallback.
  if (existing && !isStaged) return false;

  // If it's already in the pending queue or buffer, don't move it yet!
  const isQueued =
    G.pendingAbilities.some((p) => p.sourceCardId === card.gameCardId) ||
    G.triggerBuffer.some((p) => p.sourceCardId === card.gameCardId);
  if (isQueued) return false;

  // Revealed card that wasn't moved yet.
  // Fallback to Hand if it has a playCard or moveToZone(hand) ability, else Sidelined
  const handBound = relevantAbilities.some((a) => isHandBound(a.actions));
  // Dispatch can use a filtered snapshot to suppress a Trigger. Preserve the
  // actual card so observers can still check its printed abilities.
  const stagedCard = G.resolution.find((candidate) => candidate.gameCardId === card.gameCardId);

  settleUnclaimedLifeCard(
    G,
    targetField,
    stagedCard ?? card,
    handBound ? 'hand' : 'sidelined',
    isStaged,
  );

  // Set Public Reveal for UI even if no ability matched
  recordPublicReveal(G, card.gameCardId, playerId, 'lifeDamage', 'onTrigger');
  return isStaged && !handBound;
}

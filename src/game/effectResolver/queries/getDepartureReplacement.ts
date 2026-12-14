import type { CardInstance, GameState, ZoneChangeCause } from '@core-types';
import { getAllAbilities } from '../../selectors/cardRuntime';
import { conditionsMet } from './conditions';
import { isAbilitySuppressed } from './isAbilitySuppressed';

/** A self-scoped grant redirects only an opponent ability's field departure. */
export function getDepartureReplacement(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  fromZone: string,
  toZone: string,
  cause: ZoneChangeCause | undefined,
): string | undefined {
  if (!isFieldDeparture(fromZone, toZone)) return;
  if (!isOpponentAbility(G, ownerId, cause)) return;
  if (isAbilitySuppressed(card, 'continuous', G, 'card')) return;
  for (const ability of getAllAbilities(card, G)) {
    const replacement = ability.departureReplacement;
    if (ability.timing !== 'continuous' || replacement?.destinationZone !== 'hand') continue;
    if (replacement.excludedDestinations.some((zone) => zone === toZone)) continue;
    if (!conditionsMet(G, ability, card.gameCardId, ownerId)) continue;
    return replacement.destinationZone;
  }
}

function isFieldDeparture(fromZone: string, toZone: string): boolean {
  return (
    ['frontLine', 'energyLine'].includes(fromZone) &&
    !['frontLine', 'energyLine', 'otherLine'].includes(toZone)
  );
}

function isOpponentAbility(
  G: GameState,
  ownerId: string,
  cause: ZoneChangeCause | undefined,
): boolean {
  return (
    cause?.category === 'ability' &&
    !!cause.sourcePlayerId &&
    cause.sourcePlayerId !== ownerId &&
    [G.playerId, G.playerTwoId].includes(cause.sourcePlayerId)
  );
}

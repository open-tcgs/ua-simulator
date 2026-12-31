import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { CardInstance, GameState } from '@core-types';
import { conditionsMet } from './conditions';

/** Checks only the conditions that gate a card being played as a Raid. */
export function isRaidPrerequisitesMet(
  G: GameState,
  card: CardInstance,
  playerId: string,
): boolean {
  const prerequisites = resolveCardDefinition(card).keywords?.raid?.raidPrerequisites;
  if (!prerequisites?.length) return true;

  return conditionsMet(G, { conditions: prerequisites }, card.gameCardId, playerId);
}

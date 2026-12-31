import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardInstance, GameState } from '@core-types';
import { isCardAbilitiesSuppressed, isCardBaseSuppressed } from '../../selectors/cardRuntime';
import { conditionsMet } from './conditions';
import { getPlayerField } from './getPlayerField';

type FieldLineZone = 'frontLine' | 'energyLine';

function isFieldLineZone(zone: string): zone is FieldLineZone {
  return zone === 'frontLine' || zone === 'energyLine';
}

function isSuppressedOnOwnerField(G: GameState, card: CardInstance, ownerId: string): boolean {
  if (!isCardAbilitiesSuppressed(card, G) && !isCardBaseSuppressed(card, G)) return false;

  const field = getPlayerField(G, ownerId);
  return [field.frontLine, field.energyLine]
    .flat()
    .some((candidate) => candidate?.gameCardId === card.gameCardId);
}

/**
 * Returns whether a card may enter the final field-line destination.
 *
 * Printed self rules are suppressed only while the suppressed card is itself
 * on its owner's field. A stale suppression marker carried from a non-field
 * zone must not grant a bypass before the card first enters play.
 */
export function canEnterFieldZone(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  destinationZone: string,
): boolean {
  if (!isFieldLineZone(destinationZone)) return true;
  if (isSuppressedOnOwnerField(G, card, ownerId)) return true;
  if (resolveCardDefinition(card).prohibitedFieldEntryZones?.includes(destinationZone)) return false;
  const restrictions = resolveCardDefinition(card).playRestrictions?.filter(
    (rule) =>
      rule.appliesToEffectMovement && (rule.zone === destinationZone || rule.zone === 'any'),
  );
  if (!restrictions?.length) return true;

  // The movement flag applies when a card changes lines on its owner's field.
  const sourceLine = destinationZone === 'frontLine' ? 'energyLine' : 'frontLine';
  const source = getPlayerField(G, ownerId)[sourceLine];
  return (
    !source.some((candidate) => candidate?.gameCardId === card.gameCardId) ||
    restrictions.every((rule) => conditionsMet(G, rule, card.gameCardId, ownerId))
  );
}

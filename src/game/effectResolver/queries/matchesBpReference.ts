import { printedSnapshotFields } from '../../../types/card/legacyCompatibility';
import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardInstance, CardRestrictions, GameState } from '@core-types';
import type { SavedBpReference } from '../../../types/gameState/resolution/bpReference';
import { matchesRestrictions } from './matchesRestrictions';

/** Snapshot matching owns zone/owner filtering, normally performed by selection. */
export function matchesBpReference(
  G: GameState,
  card: CardInstance,
  reference: SavedBpReference,
  restrictions: CardRestrictions | undefined,
  playerId: string,
  sourceCardId: string,
): boolean {
  if (!restrictions) return true;
  if (!matchesReferenceScope(reference, restrictions, playerId)) return false;
  if (
    restrictions.anyOf &&
    !restrictions.anyOf.some((branch) =>
      matchesBpReference(G, card, reference, branch, playerId, sourceCardId),
    )
  )
    return false;
  const ordinary = { ...restrictions };
  delete ordinary.zones;
  delete ordinary.targetField;
  delete ordinary.anyOf;
  const definition = resolveCardDefinition(card);
  const snapshot = {
    ...printedSnapshotFields(definition),
    ...card,
    cardsUnder: card.cardsUnder,
    type: reference.effectiveType ?? definition.type,
    power: reference.resolvedBp,
    tempBP: 0,
  };
  return matchesRestrictions(snapshot, ordinary, {
    G,
    playerId,
    sourceCardId,
    effectivePower: reference.resolvedBp,
  });
}

function matchesReferenceScope(
  reference: SavedBpReference,
  restrictions: CardRestrictions,
  playerId: string,
): boolean {
  if (
    restrictions.zones?.length &&
    !restrictions.zones.some((zone) => zone === reference.originalZone)
  )
    return false;
  if (restrictions.targetField === 'self' && reference.ownerId !== playerId) return false;
  if (restrictions.targetField === 'opponent' && reference.ownerId === playerId) return false;
  return true;
}

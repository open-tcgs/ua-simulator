import { getPrintedAbilities } from '../selectors/cardDefinitionResolver';
import type { CardInstance, EffectAction, GameState } from '@core-types';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { getPower } from '../effectResolver/queries/getPower';

/** Capture a value before movement resets the referenced card's runtime state. */
export function saveBpReferenceHandler(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
  lastCount: number,
): number {
  if (action.type !== 'saveBpReference' || !G.activeResolution) return lastCount;
  const cardId = G.activeResolution.lastMovedCardId;
  const location = cardId ? findCardContainer(G, cardId) : undefined;
  const card = location?.container.find((candidate) => candidate.gameCardId === cardId);
  if (!card || !location) return lastCount;
  const identity = getRevealedIdentity(
    G,
    card,
    location.playerId,
    location.zone,
    sourceCardId,
    playerId,
  );
  const referenceValue = identity ?? {
    baseBp: getPower(card, G, location.playerId),
    effectiveType: undefined,
  };
  const bp = referenceValue.baseBp;
  G.activeResolution.savedBpReferences ??= {};
  G.activeResolution.savedBpReferences[action.resultKey] = {
    cardId: card.gameCardId,
    ownerId: location.playerId,
    originalZone: location.zone,
    effectiveType: referenceValue.effectiveType,
    unmodifiedBp: bp,
    resolvedBp: bp,
    decidedModifierIds: [],
    complete: false,
  };
  return lastCount;
}

function getRevealedIdentity(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  zone: string,
  sourceCardId: string,
  playerId: string,
) {
  if (ownerId !== playerId || zone !== 'hand') return;
  const reveal = G.lastPublicReveal;
  if (!reveal || reveal.cardId !== card.gameCardId) return;
  if (reveal.sourceCardId !== sourceCardId || reveal.playerId !== playerId) return;
  return getPrintedAbilities(card).find(
    (ability) => ability.timing === 'continuous' && ability.revealedReference?.sourceZone === zone,
  )?.revealedReference;
}

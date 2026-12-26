import { cardStorage } from './cardStorage';
import type { CardInstance } from '../atoms/runtimeCard';
import type { GameState } from '../../types/gameState/state';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import { refreshTopDeckVisibility } from '../visibility';
import { placeCardsInDeck } from './piles';

type RevealSelection = {
  card: CardInstance;
  ownerId: string;
  sourceIndex: number;
  container: CardInstance[];
};

export type RevealResolution = {
  cards: CardInstance[];
  ownerId: string;
  selections: RevealSelection[] | null;
};

function extractCardsFromSource(
  G: GameState,
  sourceZone: string,
  count: number,
  sourceCard: CardInstance | null,
  playerId: string,
  keepInSource: boolean,
): CardInstance[] {
  const field = getPlayerField(G, playerId);
  if (count <= 0) return [];
  const takeFromEnd = (cards: CardInstance[]) =>
    keepInSource ? cards.slice(-count) : cardStorage.remove(cards, -count, cards.length);
  switch (sourceZone) {
    case 'deck': {
      const cards = takeFromEnd(field.deck).reverse();
      if (!keepInSource) refreshTopDeckVisibility(field.deck);
      return cards;
    }
    case 'life':
      return takeFromEnd(field.life).reverse();
    case 'hand':
      return takeFromEnd(field.hand);
    case 'under': {
      if (sourceCard?.cardsUnder) {
        return takeFromEnd(sourceCard.cardsUnder);
      }
      return [];
    }
    default:
      return [];
  }
}

export function extractChosenCardsFromSource(
  G: GameState,
  chosenTargets: string[] | undefined,
  sourceZone: string,
  requestedCount: number,
  keepInSource: boolean,
): RevealSelection[] | null {
  if (chosenTargets === undefined) {
    return null;
  }

  const selections = chosenTargets
    .slice(0, requestedCount)
    .map((targetId) => buildRevealSelection(G, targetId, sourceZone))
    .filter(
      (selection: RevealSelection | null): selection is RevealSelection => selection !== null,
    );

  if (selections.length === 0) {
    return [];
  }

  if (!keepInSource) removeSelectionsFromContainers(selections);

  return selections;
}

function buildRevealSelection(
  G: GameState,
  targetId: string,
  sourceZone: string,
): RevealSelection | null {
  const containerInfo = findCardContainer(G, targetId);
  if (!containerInfo || containerInfo.zone !== sourceZone) {
    return null;
  }

  const sourceIndex = containerInfo.container.findIndex((card) => card.gameCardId === targetId);
  if (sourceIndex < 0) {
    return null;
  }

  const card = containerInfo.container[sourceIndex];
  if (!card) {
    return null;
  }

  return {
    card,
    ownerId: containerInfo.playerId,
    sourceIndex,
    container: containerInfo.container,
  };
}

function groupSelectionsByContainer(
  selections: RevealSelection[],
): Map<CardInstance[], RevealSelection[]> {
  const groupedSelections = new Map<CardInstance[], RevealSelection[]>();

  for (const selection of selections) {
    const existing = groupedSelections.get(selection.container) ?? [];
    existing.push(selection);
    groupedSelections.set(selection.container, existing);
  }

  return groupedSelections;
}

function removeSelectionsFromContainers(selections: RevealSelection[]) {
  for (const containerSelections of groupSelectionsByContainer(selections).values()) {
    containerSelections
      .slice()
      .sort((left, right) => right.sourceIndex - left.sourceIndex)
      .forEach((selection) => {
        cardStorage.remove(selection.container, selection.sourceIndex, 1);
      });
  }
}

export function shouldPersistRevealInSource(sourceZone: string, destinationZone?: string): boolean {
  if (sourceZone === 'life' && (!destinationZone || destinationZone === 'none')) {
    return true;
  }
  return false;
}

export function prepareCardsForReveal(
  cards: CardInstance[],
  sourceZone: string,
  destinationZone?: string,
  isPublic: boolean = true,
): CardInstance[] {
  if (!isPublic || !shouldPersistRevealInSource(sourceZone, destinationZone)) {
    return cards;
  }

  const hiddenCards = cards.filter((card) => card.visibility !== 'public');
  hiddenCards.forEach((card) => {
    card.visibility = 'public';
  });

  return hiddenCards;
}

function returnCardsToSource(
  G: GameState,
  cards: CardInstance[],
  sourceZone: string,
  sourceCard: CardInstance | null,
  playerId: string,
) {
  const field = getPlayerField(G, playerId);
  switch (sourceZone) {
    case 'deck':
      placeCardsInDeck(field.deck, cards, 'top');
      break;
    case 'life':
      cardStorage.insert(field.life, cards.reverse());
      break;
    case 'hand':
      cardStorage.restore(field.hand, cards);
      break;
    case 'under': {
      if (sourceCard) {
        const attachments = cardStorage.ensureAttachments(sourceCard);
        const toPush: CardInstance[] = cards.map((c) => ({
          ...c,
          visibility: c.visibility === 'hidden' ? 'hidden' : 'public',
        }));
        cardStorage.insert(attachments, toPush);
      }
      break;
    }
  }
}

function returnSelectionsToSource(selections: RevealSelection[]) {
  for (const containerSelections of groupSelectionsByContainer(selections).values()) {
    containerSelections
      .slice()
      .sort((left, right) => left.sourceIndex - right.sourceIndex)
      .forEach((selection) => {
        cardStorage.restore(selection.container, [selection.card], selection.sourceIndex);
      });
  }
}

export function resolveRevealCards(
  G: GameState,
  chosenTargets: string[] | undefined,
  sourceZone: string,
  requestedCount: number,
  sourceCard: CardInstance | null,
  fallbackOwnerId: string,
  keepInSource: boolean,
): RevealResolution {
  const selections = extractChosenCardsFromSource(
    G,
    chosenTargets,
    sourceZone,
    requestedCount,
    keepInSource,
  );
  if (selections) {
    return {
      cards: selections.map((selection) => selection.card),
      ownerId: selections[0]?.ownerId ?? fallbackOwnerId,
      selections,
    };
  }

  return {
    cards: extractCardsFromSource(
      G,
      sourceZone,
      requestedCount,
      sourceCard,
      fallbackOwnerId,
      keepInSource,
    ),
    ownerId: fallbackOwnerId,
    selections: null,
  };
}

function restoreExplicitDestination(
  G: GameState,
  destinationZone: string,
  revealResolution: RevealResolution,
  faceUpTopCard: boolean,
): boolean {
  if (destinationZone === 'deck') {
    for (const card of revealResolution.cards) {
      const ownerId =
        revealResolution.selections?.find((selection) => selection.card === card)?.ownerId ??
        revealResolution.ownerId;
      placeCardsInDeck(getPlayerField(G, ownerId).deck, [card], 'top', faceUpTopCard);
    }
    return true;
  }

  if (destinationZone === 'hand' && revealResolution.selections) {
    for (const selection of revealResolution.selections) {
      cardStorage.restore(getPlayerField(G, selection.ownerId).hand, [selection.card]);
    }
    return true;
  }

  return false;
}

/** Restore an in-place reveal without emitting ordinary movement history. */
export function restoreRevealCards(
  G: GameState,
  resolution: RevealResolution,
  sourceZone: string,
  destinationZone: string | undefined,
  sourceCard: CardInstance | null,
  faceUpTopCard: boolean,
): void {
  if (
    destinationZone === sourceZone &&
    restoreExplicitDestination(G, destinationZone, resolution, faceUpTopCard)
  )
    return;

  if (resolution.selections) {
    returnSelectionsToSource(resolution.selections);
    return;
  }

  returnCardsToSource(G, resolution.cards, sourceZone, sourceCard, resolution.ownerId);
}

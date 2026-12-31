import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { GameState } from '@core-types';
import { findCardContainer } from './findCardContainer';
import { findCardById } from './findCardById';
import { getPower } from './getPower';

export function getPositiveFieldCardIds(G: GameState, turnPlayerId?: string): string[] {
  const fields = [
    ['0', G.playerField],
    ['1', G.playerTwoField],
  ] as const;
  return fields.flatMap(([owner, field]) =>
    [...field.frontLine, ...field.energyLine]
      .filter((card) => card != null && resolveCardDefinition(card).type === 'character' && getPower(card, G, owner, turnPlayerId) > 0)
      .map((card) => card.gameCardId),
  );
}

export function isZeroBpFieldCharacter(
  G: GameState,
  cardId: string,
  turnPlayerId?: string,
): boolean {
  const location = findCardContainer(G, cardId);
  if (location?.zone !== 'frontLine' && location?.zone !== 'energyLine') return false;
  const card = findCardById(G, cardId);
  return card != null && resolveCardDefinition(card).type === 'character' && getPower(card, G, location.playerId, turnPlayerId) <= 0;
}

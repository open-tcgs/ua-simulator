import { optionalCardDefinition } from '../selectors/cardDefinitionResolver';
import { GameState } from '@core-types';
import { transferWithinField } from '../movement/placement';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import { getPlayerMaxHandSize } from '../effectResolver/queries/getPlayerMaxHandSize';

export const orchestration = {
  removeCardFromHand: (
    G: GameState,
    playerID: string,
    cardId: string,
    to: 'removal' | 'sidelined',
  ) => {
    const field = getPlayerField(G, playerID);
    const limit = getPlayerMaxHandSize(G, playerID);
    const card = field.hand.find((candidate) => candidate.gameCardId === cardId);
    const destination = field.hand.length > limit ? (optionalCardDefinition(card)?.limitOverflowDestination ?? to) : to;
    transferWithinField(field, cardId, 'hand', destination);
    if (destination === 'sidelined') {
      G.turnHistory.sidelinedThisTurn = true;
    }
    return { okToMoveOn: field.hand.length <= limit };
  },
};

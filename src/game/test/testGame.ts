import { createGame } from '../createGame';
import { instantiateDeck } from '../createInitialState';
import { createTestCard } from './builders';

const deck = () => instantiateDeck(Array.from({ length: 50 }, () => createTestCard()));
export const testGame = createGame({ playerOne: deck, playerTwo: deck }, { localMoves: true });

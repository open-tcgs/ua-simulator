import { Client } from 'boardgame.io/client';
import { expect, it } from 'vitest';
import { createGame } from './createGame';
import { instantiateDeck } from './createInitialState';
import { setupGame } from './setupGame';
import { createTestApCard, createTestCard } from './test/factories';

function deck() {
  return instantiateDeck(Array.from({ length: 50 }, () => createTestCard()));
}

it('runs setup and enters play with only the rules plugins and supplied decks', () => {
  const game = createGame({ playerOne: deck, playerTwo: deck });
  expect(game.ai).toBeUndefined();
  expect(game.plugins?.map((plugin) => plugin.name)).toEqual([
    'opponent-random',
    'legacy-keyword-state',
    'flatRaidUndo',
  ]);
  const client = Client({ game, playerID: '0', debug: false });
  client.start();
  try {
    expect(client.moves.resetGame).toBeUndefined();
    expect(client.moves.loadDeck).toBeUndefined();
    expect(client.moves.placeDebugUnit).toBeUndefined();
    expect(client.getState()?.G.playerField.hand).toHaveLength(7);
    expect(client.getState()?.G.playerField.apLine).toMatchObject([
      { cardNumber: 'AP-1', isAvailable: true, isUsed: false },
      { cardNumber: 'AP-2', isAvailable: false, isUsed: false },
      { cardNumber: 'AP-3', isAvailable: false, isUsed: false },
    ]);
    expect(client.getState()?.G.playerField.apLine.every((card) => !card.imageSrc)).toBe(true);
    client.moves.submitDeck(deck());
    client.updatePlayerID('1');
    client.moves.submitDeck(deck());
    const winner = client.getState()!.G.preGame!.winner!;
    expect(['0', '1']).toContain(winner);
    client.updatePlayerID(winner);
    client.moves.chooseTurnOrder('first');
    client.moves.keepHand();
    client.updatePlayerID(winner === '0' ? '1' : '0');
    client.moves.keepHand();
    const state = client.getState()!;
    expect(state.ctx.phase).toBe('play');
    expect(state.ctx.currentPlayer).toBe(winner);
    expect(state.G.playerField.life).toHaveLength(7);
    expect(state.G.playerTwoField.life).toHaveLength(7);
  } finally {
    client.stop();
  }
});

it('preserves AP artwork explicitly supplied by the host', () => {
  const supplied = createTestApCard({ imageSrc: 'https://example.invalid/sample-ap.webp' });
  const state = setupGame({ playerOne: deck, playerTwo: deck }, { p1ApCards: [supplied] });
  expect(state.playerField.apLine).toEqual([supplied]);
  expect(state.playerTwoField.apLine.every((card) => !card.imageSrc)).toBe(true);
});

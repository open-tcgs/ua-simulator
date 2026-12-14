import { describe, it, expect } from 'vitest';
import { createTestGameState } from '../test/factories';
import { debugMoves } from './debugMoves';
import { GameState } from '../../types';

describe('debugMoves', () => {
  it('should spawn a card to hand', () => {
    const G = createTestGameState();
    const cardKey = 'UE03BT/JJK-1-037';
    const initialHandSize = G.playerField.hand.length;

    debugMoves.spawnCard({ G } as { G: GameState }, { cardKey, zone: 'hand', playerId: '0' });

    expect(G.playerField.hand.length).toBe(initialHandSize + 1);
    expect(G.playerField.hand[G.playerField.hand.length - 1].cardNumber).toBe(cardKey);
  });

  it('replaces the selected life card and sidelines the replaced card', () => {
    const G = createTestGameState();
    const firstLife = { name: 'First Life', gameCardId: 'first-life', visibility: 'hidden' };
    const selectedLife = {
      name: 'Selected Life',
      gameCardId: 'selected-life',
      visibility: 'hidden',
    };
    const replacement = {
      name: 'Replacement',
      gameCardId: 'replacement',
      visibility: 'public',
    } as GameState['playerField']['life'][number];
    G.playerField.life = [firstLife, selectedLife] as typeof G.playerField.life;

    debugMoves.replaceLifeCard({ G } as { G: GameState }, {
      card: replacement,
      lifeIndex: 1,
      playerId: '0',
    });

    expect(G.playerField.life).toEqual([
      firstLife,
      expect.objectContaining({ gameCardId: 'replacement', visibility: 'hidden' }),
    ]);
    expect(G.playerField.sidelined).toContainEqual(
      expect.objectContaining({ gameCardId: 'selected-life', visibility: 'public' }),
    );
  });

  it('does not replace a missing life card', () => {
    const G = createTestGameState();
    const originalLife = { name: 'Life', gameCardId: 'life', visibility: 'hidden' };
    G.playerField.life = [originalLife] as typeof G.playerField.life;

    const result = debugMoves.replaceLifeCard({ G } as { G: GameState }, {
      card: {
        name: 'Replacement',
        gameCardId: 'replacement',
      } as GameState['playerField']['life'][number],
      lifeIndex: 1,
      playerId: '0',
    });

    expect(result).toBe('INVALID_MOVE');
    expect(G.playerField.life).toEqual([originalLife]);
    expect(G.playerField.sidelined).toHaveLength(0);
  });

  it('should update life (incrementing)', () => {
    const G = createTestGameState();
    G.playerField.life = []; // Start empty
    G.playerField.deck = Array(5).fill({ name: 'Test' });

    debugMoves.updateResource({ G } as { G: GameState }, {
      resource: 'life',
      value: 3,
      playerId: '0',
    });

    expect(G.playerField.life.length).toBe(3);
    expect(G.playerField.deck.length).toBe(2);
  });

  it('should update life (decrementing)', () => {
    const G = createTestGameState();
    G.playerField.life = Array(5).fill({ name: 'Test' });

    debugMoves.updateResource({ G } as { G: GameState }, {
      resource: 'life',
      value: 2,
      playerId: '0',
    });

    expect(G.playerField.life.length).toBe(2);
  });

  it('should set apAvailable and sync apLine', () => {
    const G = createTestGameState();

    debugMoves.updateResource({ G } as { G: GameState }, {
      resource: 'apAvailable',
      value: 2,
      playerId: '0',
    });

    expect(G.playerField.apAvailable).toBe(2);
    expect(G.playerField.apLine[0].isAvailable).toBe(true);
    expect(G.playerField.apLine[1].isAvailable).toBe(true);
    expect(G.playerField.apLine[0].isUsed).toBe(false);
    expect(G.playerField.apLine[1].isUsed).toBe(false);
  });

  it('should force set energyAvailable', () => {
    const G = createTestGameState();

    debugMoves.updateResource({ G } as { G: GameState }, {
      resource: 'energyAvailable',
      value: 10,
      playerId: '0',
    });

    expect(G.playerField.energyAvailable).toBe(10);
  });
});

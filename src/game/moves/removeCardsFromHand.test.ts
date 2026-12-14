import { describe, it, expect } from 'vitest';
import { createTestGameState, createTestCard } from '../test/factories';
import { orchestration } from './removeCardsFromHand';

describe('removeCardFromHand', () => {
  const createMaxHandSizeCard = (value: number) =>
    createTestCard({
      gameCardId: `max-hand-${value}`,
      ruleModifiers: {
        maxHandSize: {
          value,
          scope: 'controller',
          activeZones: ['frontLine', 'energyLine'],
        },
      },
    });

  it('moves card from hand to removal', () => {
    const card = createTestCard({ gameCardId: 'target', visibility: 'private' });
    const G = createTestGameState();
    G.playerField.hand = [card];

    const result = orchestration.removeCardFromHand(G, '0', 'target', 'removal');

    expect(G.playerField.hand).toHaveLength(0);
    expect(G.playerField.removal).toContainEqual(card);
    expect(G.playerField.removal[0].visibility).toBe('public');
    expect(result.okToMoveOn).toBe(true);
  });

  it('moves card from hand to sidelined and sets sidelinedThisTurn', () => {
    const card = createTestCard({ gameCardId: 'target', visibility: 'private' });
    const G = createTestGameState();
    G.playerField.hand = [card];
    G.turnHistory.sidelinedThisTurn = false;

    orchestration.removeCardFromHand(G, '0', 'target', 'sidelined');

    expect(G.playerField.hand).toHaveLength(0);
    expect(G.playerField.sidelined).toContainEqual(card);
    expect(G.playerField.sidelined[0].visibility).toBe('public');
    expect(G.turnHistory.sidelinedThisTurn).toBe(true);
  });

  it('returns okToMoveOn: false when hand size > 8 after removal', () => {
    const G = createTestGameState();
    const hand = Array.from({ length: 10 }, (_, i) => createTestCard({ gameCardId: `c${i}` }));
    G.playerField.hand = hand;

    const result = orchestration.removeCardFromHand(G, '0', 'c0', 'removal');

    expect(G.playerField.hand).toHaveLength(9);
    expect(result.okToMoveOn).toBe(false);
  });

  it('returns okToMoveOn: true when hand size <= 8 after removal', () => {
    const G = createTestGameState();
    const hand = Array.from({ length: 9 }, (_, i) => createTestCard({ gameCardId: `c${i}` }));
    G.playerField.hand = hand;

    const result = orchestration.removeCardFromHand(G, '0', 'c0', 'removal');

    expect(G.playerField.hand).toHaveLength(8);
    expect(result.okToMoveOn).toBe(true);
  });

  it('returns okToMoveOn: false until hand size reaches the active max hand size modifier', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [createMaxHandSizeCard(15)];
    G.playerField.hand = Array.from({ length: 17 }, (_, i) =>
      createTestCard({ gameCardId: `c${i}` }),
    );

    const result = orchestration.removeCardFromHand(G, '0', 'c0', 'removal');

    expect(G.playerField.hand).toHaveLength(16);
    expect(result.okToMoveOn).toBe(false);
  });

  it('returns okToMoveOn: true at the active max hand size modifier', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [createMaxHandSizeCard(15)];
    G.playerField.hand = Array.from({ length: 16 }, (_, i) =>
      createTestCard({ gameCardId: `c${i}` }),
    );

    const result = orchestration.removeCardFromHand(G, '0', 'c0', 'removal');

    expect(G.playerField.hand).toHaveLength(15);
    expect(result.okToMoveOn).toBe(true);
  });

  it('Player 2 can remove cards (Symmetry)', () => {
    const card = createTestCard({ gameCardId: 'target' });
    const G = createTestGameState();
    G.playerTwoField.hand = [card];

    orchestration.removeCardFromHand(G, '1', 'target', 'removal');

    expect(G.playerTwoField.hand).toHaveLength(0);
    expect(G.playerTwoField.removal).toContainEqual(card);
  });
});

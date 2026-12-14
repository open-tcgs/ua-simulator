import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { moveCard } from '../mutators/moveCard';

function protectedState() {
  const card = createTestCard({
    gameCardId: 'protected',
    tempAbilities: [
      {
        id: 'return-grant',
        timing: 'continuous',
        actions: [],
        duration: 'untilStartOfNextTurn',
        departureReplacement: {
          destinationZone: 'hand',
          excludedDestinations: ['hand'],
          sourceOwner: 'opponent',
        },
      },
    ],
  });
  return createTestGameState({ playerField: createTestField({ frontLine: [card] }) });
}

describe('granted departure replacement', () => {
  it.each(['sidelined', 'removal', 'deck', 'life', 'under'])(
    'redirects opponent ability departure to %s and clears the grant',
    (destination) => {
      const G = protectedState();
      moveCard(G, 'protected', destination, 'opponent', undefined, {
        category: 'ability',
        sourcePlayerId: '1',
      });
      expect(G.playerField.hand.map((c) => c.gameCardId)).toContain('protected');
      expect(G.playerField.frontLine).toHaveLength(0);
      expect(G.playerField.hand[0].tempAbilities).toHaveLength(0);
    },
  );
  it('does not redirect own abilities or field-line movement, and does not duplicate a hand return', () => {
    const own = protectedState();
    moveCard(own, 'protected', 'sidelined', 'own', undefined, {
      category: 'ability',
      sourcePlayerId: '0',
    });
    expect(own.playerField.sidelined.map((c) => c.gameCardId)).toContain('protected');
    const line = protectedState();
    moveCard(line, 'protected', 'energyLine', 'opponent', undefined, {
      category: 'ability',
      sourcePlayerId: '1',
    });
    expect(line.playerField.energyLine.map((c) => c.gameCardId)).toContain('protected');
    const hand = protectedState();
    moveCard(hand, 'protected', 'hand', 'opponent', undefined, {
      category: 'ability',
      sourcePlayerId: '1',
    });
    expect(hand.playerField.hand).toHaveLength(1);
  });
  it('fails closed for missing provenance, battle and suppressed grants', () => {
    const missing = protectedState();
    moveCard(missing, 'protected', 'sidelined');
    expect(missing.playerField.sidelined).toHaveLength(1);
    const battle = protectedState();
    moveCard(battle, 'protected', 'sidelined', 'opponent', undefined, {
      category: 'battle',
      sourcePlayerId: '1',
    });
    expect(battle.playerField.sidelined).toHaveLength(1);
    const suppressed = protectedState();
    suppressed.playerField.frontLine[0]!.abilitiesSuppressed = true;
    moveCard(suppressed, 'protected', 'sidelined', 'opponent', undefined, {
      category: 'ability',
      sourcePlayerId: '1',
    });
    expect(suppressed.playerField.sidelined).toHaveLength(1);
  });
  it('clears the grant under a host and does not revive it after detaching to the field', () => {
    const G = protectedState();
    G.playerField.frontLine.push(createTestCard({ gameCardId: 'host' }));
    moveCard(G, 'protected', 'under', 'host', undefined, {
      category: 'ability',
      sourcePlayerId: '0',
    });
    expect(G.playerField.frontLine[0]!.cardsUnder?.[0].tempAbilities).toHaveLength(0);
    moveCard(G, 'protected', 'frontLine', 'host', undefined, {
      category: 'ability',
      sourcePlayerId: '0',
    });
    moveCard(G, 'protected', 'sidelined', 'opponent', undefined, {
      category: 'ability',
      sourcePlayerId: '1',
    });
    expect(G.playerField.hand).toHaveLength(0);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toContain('protected');
  });
});

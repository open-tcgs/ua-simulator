import { describe, it, expect } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { searchZoneHandler } from './searchZone';
import { SearchZoneAction } from '../../types/actions/families';
import type { ProtectionRule } from '@core-types';

describe('searchZone action', () => {
  it('should move a matching card from sideline to hand automatically', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [];
    G.playerField.hand = [];

    const matchingCard = createTestCard({ gameCardId: 'match', affinities: 'Sample Region' });
    const nonMatchingCard = createTestCard({ gameCardId: 'no-match', affinities: 'Other' });

    G.playerField.sidelined = [matchingCard, nonMatchingCard];

    const action: SearchZoneAction = {
      type: 'searchZone',
      restrictions: { zones: ['sidelined'], affinity: 'Sample Region' },
      destinationZone: 'hand',
      count: 1,
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.hand.map((c) => c.gameCardId)).toContain('match');
    expect(G.playerField.sidelined.map((c) => c.gameCardId)).toContain('no-match');
    expect(G.playerField.sidelined.length).toBe(1);
  });

  it('should move multiple matching cards if count > 1', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [];
    G.playerField.hand = [];

    const card1 = createTestCard({ gameCardId: '1', affinities: 'Sample Region' });
    const card2 = createTestCard({ gameCardId: '2', affinities: 'Sample Region' });

    G.playerField.sidelined = [card1, card2];

    const action: SearchZoneAction = {
      type: 'searchZone',
      restrictions: { zones: ['sidelined'], affinity: 'Sample Region' },
      destinationZone: 'hand',
      count: 2,
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(2);
    expect(G.playerField.hand.length).toBe(2);
    expect(G.playerField.sidelined.length).toBe(0);
  });

  it('should use chosenTargets if target is choice', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [];
    G.playerField.hand = [];

    const card1 = createTestCard({ gameCardId: 'choice-1', affinities: 'Sample Region' });
    const card2 = createTestCard({ gameCardId: 'choice-2', affinities: 'Sample Region' });

    G.playerField.sidelined = [card1, card2];

    const action: SearchZoneAction = {
      type: 'searchZone',
      target: 'choice',
      restrictions: { zones: ['sidelined'], affinity: 'Sample Region' },
      destinationZone: 'hand',
      count: 1,
      chosenTargets: ['choice-2'],
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.hand.map((c) => c.gameCardId)).toContain('choice-2');
    expect(G.playerField.sidelined.map((c) => c.gameCardId)).toContain('choice-1');
  });

  it('should move an opponentDecision card from the opponent sideline to their removal', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [createTestCard({ gameCardId: 'source-side', affinities: 'Sample Region' })];
    G.playerTwoField.sidelined = [
      createTestCard({ gameCardId: 'opponent-side', affinities: 'Sample Region' }),
    ];
    G.playerTwoField.removal = [];

    const action: SearchZoneAction = {
      type: 'searchZone',
      target: 'opponentDecision',
      restrictions: { zones: ['sidelined'], targetField: 'opponent' },
      destinationZone: 'removal',
      count: 1,
      chosenTargets: ['opponent-side'],
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(1);
    expect(G.playerTwoField.removal.map((c) => c.gameCardId)).toEqual(['opponent-side']);
    expect(G.playerField.sidelined.map((c) => c.gameCardId)).toEqual(['source-side']);
  });

  it('should move two opponentDecision cards from the opponent sideline to their removal', () => {
    const G = createTestGameState();
    G.playerTwoField.sidelined = [
      createTestCard({ gameCardId: 'opponent-side-1', affinities: 'Sample Region' }),
      createTestCard({ gameCardId: 'opponent-side-2', affinities: 'Sample Region' }),
      createTestCard({ gameCardId: 'opponent-side-3', affinities: 'Sample Region' }),
    ];
    G.playerTwoField.removal = [];

    const action: SearchZoneAction = {
      type: 'searchZone',
      target: 'opponentDecision',
      restrictions: { zones: ['sidelined'], targetField: 'opponent' },
      destinationZone: 'removal',
      count: 2,
      chosenTargets: ['opponent-side-1', 'opponent-side-2'],
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(2);
    expect(G.playerTwoField.removal.map((c) => c.gameCardId)).toEqual([
      'opponent-side-1',
      'opponent-side-2',
    ]);
    expect(G.playerTwoField.sidelined.map((c) => c.gameCardId)).toEqual(['opponent-side-3']);
  });

  it('should not move source player sideline cards for opponentDecision searchZone', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [createTestCard({ gameCardId: 'source-side', affinities: 'Sample Region' })];
    G.playerField.removal = [];
    G.playerTwoField.sidelined = [
      createTestCard({ gameCardId: 'opponent-side', affinities: 'Sample Region' }),
    ];
    G.playerTwoField.removal = [];

    const action: SearchZoneAction = {
      type: 'searchZone',
      target: 'opponentDecision',
      restrictions: { zones: ['sidelined'], targetField: 'opponent' },
      destinationZone: 'removal',
      count: 1,
      chosenTargets: ['source-side'],
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(0);
    expect(G.playerField.sidelined.map((c) => c.gameCardId)).toEqual(['source-side']);
    expect(G.playerField.removal).toHaveLength(0);
    expect(G.playerTwoField.sidelined.map((c) => c.gameCardId)).toEqual(['opponent-side']);
    expect(G.playerTwoField.removal).toHaveLength(0);
  });

  it('should allow opponentDecision searchZone to resolve with zero confirmed targets', () => {
    const G = createTestGameState();
    G.playerTwoField.sidelined = [
      createTestCard({ gameCardId: 'opponent-side', affinities: 'Sample Region' }),
    ];
    G.playerTwoField.removal = [];

    const action: SearchZoneAction = {
      type: 'searchZone',
      target: 'opponentDecision',
      restrictions: { zones: ['sidelined'], targetField: 'opponent' },
      destinationZone: 'removal',
      count: 1,
      chosenTargets: [],
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(0);
    expect(G.playerTwoField.sidelined.map((c) => c.gameCardId)).toEqual(['opponent-side']);
    expect(G.playerTwoField.removal).toHaveLength(0);
  });

  it('should save exact moved card ids when resultKey is provided', () => {
    const G = createTestGameState();
    G.activeResolution = {};
    G.playerField.sidelined = [];
    G.playerField.removal = [];

    const card1 = createTestCard({ gameCardId: 'choice-1', affinities: 'Sample Region' });
    const card2 = createTestCard({ gameCardId: 'choice-2', affinities: 'Sample Region' });

    G.playerField.sidelined = [card1, card2];

    const action: SearchZoneAction = {
      type: 'searchZone',
      target: 'choice',
      restrictions: { zones: ['sidelined'], affinity: 'Sample Region' },
      destinationZone: 'removal',
      count: 2,
      chosenTargets: ['choice-2'],
      resultKey: 'moved-cards',
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(1);
    expect(G.activeResolution.savedActionResults?.['moved-cards']).toEqual(['choice-2']);
    expect(G.playerField.removal.map((c) => c.gameCardId)).toEqual(['choice-2']);
  });

  it('should revalidate chosen search targets and skip protected injected targets', () => {
    const G = createTestGameState();
    const protection = [
      { actions: ['all'], sourceOwner: 'any', enforcement: { mode: 'block' } },
    ] as ProtectionRule[];
    const protectedTarget = createTestCard({
      gameCardId: 'protected-target',
      affinities: 'Sample Region',
      abilities: [
        {
          id: 'protected-from-search',
          timing: 'duringYourTurn',
          protection,
          actions: [],
        },
      ],
    });
    const validTarget = createTestCard({ gameCardId: 'valid-target', affinities: 'Sample Region' });

    G.playerField.sidelined = [protectedTarget, validTarget];
    G.playerField.hand = [];

    const action: SearchZoneAction = {
      type: 'searchZone',
      target: 'choice',
      restrictions: { zones: ['sidelined'], affinity: 'Sample Region' },
      destinationZone: 'hand',
      count: 2,
      chosenTargets: ['protected-target', 'valid-target'],
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.hand.map((c) => c.gameCardId)).toEqual(['valid-target']);
    expect(G.playerField.sidelined.map((c) => c.gameCardId)).toContain('protected-target');
  });

  it('should validate interactive search targets incrementally for unique properties', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [
      createTestCard({ gameCardId: 'name-a', name: 'Name A', affinities: 'Sample Region' }),
      createTestCard({ gameCardId: 'name-b', name: 'Name B', affinities: 'Sample Region' }),
      createTestCard({ gameCardId: 'name-a-copy', name: 'Name A', affinities: 'Sample Region' }),
    ];
    G.playerField.hand = [];

    const action: SearchZoneAction = {
      type: 'searchZone',
      target: 'choice',
      restrictions: { zones: ['sidelined'], affinity: 'Sample Region', uniqueProperty: 'name' },
      destinationZone: 'hand',
      count: 2,
      chosenTargets: ['name-a', 'name-b', 'name-a-copy'],
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(2);
    expect(G.playerField.hand.map((c) => c.gameCardId)).toEqual(['name-a', 'name-b']);
    expect(G.playerField.sidelined.map((c) => c.gameCardId)).toEqual(['name-a-copy']);
  });

  it('should return 0 if no cards match restrictions', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [];
    G.playerField.hand = [];

    const card = createTestCard({ gameCardId: 'no-match-color', color: 'blue' });
    G.playerField.sidelined = [card];

    const action: SearchZoneAction = {
      type: 'searchZone',
      restrictions: { zones: ['sidelined'], color: ['yellow'] },
      destinationZone: 'hand',
      count: 1,
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(0);
    expect(G.playerField.hand.length).toBe(0);
    expect(G.playerField.sidelined.length).toBe(1);
  });

  it('should handle empty zones gracefully', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [];

    const action: SearchZoneAction = {
      type: 'searchZone',
      restrictions: { zones: ['sidelined'] },
      destinationZone: 'hand',
      count: 1,
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(0);
  });

  it('should respect color restrictions', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [];
    G.playerField.hand = [];

    const yellowCard = createTestCard({ gameCardId: 'yellow-id', color: 'yellow' });
    const greenCard = createTestCard({ gameCardId: 'green-id', color: 'green' });

    G.playerField.sidelined = [yellowCard, greenCard];

    const action: SearchZoneAction = {
      type: 'searchZone',
      restrictions: { zones: ['sidelined'], color: ['yellow'] },
      destinationZone: 'hand',
      count: 1,
    };

    const result = searchZoneHandler(G, action, 'source', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.hand.map((c) => c.gameCardId)).toContain('yellow-id');
  });
});

import { describe, it, expect } from 'vitest';
import { getGameEndState } from './gameEnd';
import {
  createTestGameState,
  createTestCard,
  createTestTriggerBuffer,
  createTestAbility,
  createTestField,
} from './test/factories';

describe('getGameEndState', () => {
  it('waits for the remaining battle-win effects after Impact removes the final Life', () => {
    const G = createTestGameState();
    G.playerField.life = [createTestCard({ gameCardId: 'kept-life' })];
    G.playerTwoField.life = [];
    G.combatState.targetedPlayer = '1';
    G.combatState.phase = 'RESOLVING_LIFE_TRIGGERS';
    G.combatState.impactFollowUp = { phase: 'afterImpact' };

    expect(getGameEndState(G, ['0', '1'])).toBe(false);
    G.combatState.impactFollowUp = undefined;
    expect(getGameEndState(G, ['0', '1'])).toEqual({ winner: '0', reason: 'lifeDepleted' });
  });

  it('should return pendingGameEnd if it is already set on G', () => {
    const pendingGameEnd = {
      winner: '0',
      reason: 'cardEffect' as const,
    };
    const G = createTestGameState({
      pendingGameEnd,
    });
    const playOrder = ['0', '1'];

    expect(getGameEndState(G, playOrder)).toBe(pendingGameEnd);
  });

  it('should return false if both players have life cards remaining', () => {
    const G = createTestGameState({
      playerField: createTestField({
        life: [createTestCard({ gameCardId: 'p1-life-1' })],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'p2-life-1' })],
      }),
    });
    const playOrder = ['0', '1'];

    expect(getGameEndState(G, playOrder)).toBe(false);
  });

  it('should identify Player 2 as winner if Player 1 has 0 life and no unresolved life trigger', () => {
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'p2-life-1' })],
      }),
    });
    const playOrder = ['0', '1'];

    expect(getGameEndState(G, playOrder)).toEqual({
      winner: '1',
      reason: 'lifeDepleted',
    });
  });

  it('should identify Player 1 as winner if Player 2 has 0 life and no unresolved life trigger', () => {
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [createTestCard({ gameCardId: 'p1-life-1' })],
      }),
      playerTwoField: createTestField({
        life: [],
      }),
    });
    const playOrder = ['0', '1'];

    expect(getGameEndState(G, playOrder)).toEqual({
      winner: '0',
      reason: 'lifeDepleted',
    });
  });

  it('should not end the game if Player 1 has 0 life but has unresolved life triggers in pendingAbilities', () => {
    const unresolvedAbility = createTestAbility({ timing: 'onTrigger' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'p2-life-1' })],
      }),
      pendingAbilities: [
        createTestTriggerBuffer({
          playerId: '0',
          ability: unresolvedAbility,
        }),
      ],
    });
    const playOrder = ['0', '1'];

    expect(getGameEndState(G, playOrder)).toBe(false);
  });

  it('should not end the game if Player 1 has 0 life but has unresolved life triggers in triggerBuffer', () => {
    const unresolvedAbility = createTestAbility({ timing: 'onTrigger' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'p2-life-1' })],
      }),
      triggerBuffer: [
        createTestTriggerBuffer({
          playerId: '0',
          ability: unresolvedAbility,
        }),
      ],
    });
    const playOrder = ['0', '1'];

    expect(getGameEndState(G, playOrder)).toBe(false);
  });

  it('should end the game if Player 1 has 0 life and only non-trigger pendingAbilities', () => {
    const otherAbility = createTestAbility({ timing: 'activateMain' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'p2-life-1' })],
      }),
      pendingAbilities: [
        createTestTriggerBuffer({
          playerId: '0',
          ability: otherAbility,
        }),
      ],
    });
    const playOrder = ['0', '1'];

    expect(getGameEndState(G, playOrder)).toEqual({
      winner: '1',
      reason: 'lifeDepleted',
    });
  });

  it('should not end the game while a life-source look window holds all life cards', () => {
    const held = createTestCard({ gameCardId: 'held-life-1' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'p2-life-1' })],
      }),
    });
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'gameEndActor',
      deckWindows: {
        'life-look-1': {
          lookId: 'life-look-1',
          deckOwnerId: '0',
          visibility: 'look',
          sourceZone: 'life',
          cards: [held],
          exposedCardIds: ['held-life-1'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['held-life-1'],
          orderedBucketResults: [],
        },
      },
    };

    expect(getGameEndState(G, ['0', '1'])).toBe(false);
  });

  it('should still end the game for empty life held only in a deck-source window', () => {
    const held = createTestCard({ gameCardId: 'held-deck-1' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'p2-life-1' })],
      }),
    });
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'scry',
      deckWindows: {
        'deck-look-1': {
          lookId: 'deck-look-1',
          deckOwnerId: '0',
          visibility: 'look',
          sourceZone: 'deck',
          cards: [held],
          exposedCardIds: ['held-deck-1'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['held-deck-1'],
          orderedBucketResults: [],
        },
      },
    };

    expect(getGameEndState(G, ['0', '1'])).toEqual({
      winner: '1',
      reason: 'lifeDepleted',
    });
  });

  it('should prevent opponent defeat when opponent is at 0 life but has cards held in an opponent-life look window', () => {
    const held = createTestCard({ gameCardId: 'held-opp-life-1' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [createTestCard({ gameCardId: 'p1-life-1' })],
      }),
      playerTwoField: createTestField({
        life: [],
      }),
    });
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'scry-opponent-life',
      deckWindows: {
        'opp-life-look-1': {
          lookId: 'opp-life-look-1',
          deckOwnerId: '1',
          visibility: 'look',
          sourceZone: 'life',
          cards: [held],
          exposedCardIds: ['held-opp-life-1'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['held-opp-life-1'],
          orderedBucketResults: [],
        },
      },
    };

    expect(getGameEndState(G, ['0', '1'])).toBe(false);
  });

  it('should not prevent resolver defeat when resolver is at 0 life and holding an opponent-life look window', () => {
    const held = createTestCard({ gameCardId: 'held-opp-life-1' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'p2-life-1' })],
      }),
    });
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'scry-opponent-life',
      deckWindows: {
        'opp-life-look-1': {
          lookId: 'opp-life-look-1',
          deckOwnerId: '1',
          visibility: 'look',
          sourceZone: 'life',
          cards: [held],
          exposedCardIds: ['held-opp-life-1'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['held-opp-life-1'],
          orderedBucketResults: [],
        },
      },
    };

    expect(getGameEndState(G, ['0', '1'])).toEqual({
      winner: '1',
      reason: 'lifeDepleted',
    });
  });

  it('should not count held life from a completed life window (isComplete: true)', () => {
    const held = createTestCard({ gameCardId: 'completed-selected-life-1' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'p2-life-1' })],
      }),
    });
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'finished-life-look',
      deckWindows: {
        'completed-life-look-1': {
          lookId: 'completed-life-look-1',
          deckOwnerId: '0',
          visibility: 'look',
          sourceZone: 'life',
          cards: [],
          exposedCardIds: [],
          selectedCards: [held],
          selectedCardIds: ['completed-selected-life-1'],
          selectedCount: 1,
          remainingCardIds: [],
          orderedBucketResults: [],
          isComplete: true,
        },
      },
    };

    expect(getGameEndState(G, ['0', '1'])).toEqual({
      winner: '1',
      reason: 'lifeDepleted',
    });
  });

  it('should fail closed and not count held life when deckOwnerId is missing', () => {
    const held = createTestCard({ gameCardId: 'unowned-life-1' });
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'p2-life-1' })],
      }),
    });
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'malformed-life-look',
      deckWindows: {
        'malformed-life-look-1': {
          lookId: 'malformed-life-look-1',
          visibility: 'look',
          sourceZone: 'life',
          cards: [held],
          exposedCardIds: ['unowned-life-1'],
          selectedCards: [],
          selectedCardIds: [],
          selectedCount: 0,
          remainingCardIds: ['unowned-life-1'],
          orderedBucketResults: [],
        },
      },
    };

    expect(getGameEndState(G, ['0', '1'])).toEqual({
      winner: '1',
      reason: 'lifeDepleted',
    });
  });

  it('should identify the first loser in playOrder if both players have 0 life', () => {
    const G = createTestGameState({
      playerId: '0',
      playerField: createTestField({
        life: [],
      }),
      playerTwoField: createTestField({
        life: [],
      }),
    });

    const playOrder01 = ['0', '1'];
    expect(getGameEndState(G, playOrder01)).toEqual({
      winner: '1',
      reason: 'lifeDepleted',
    });

    const playOrder10 = ['1', '0'];
    expect(getGameEndState(G, playOrder10)).toEqual({
      winner: '0',
      reason: 'lifeDepleted',
    });
  });
});

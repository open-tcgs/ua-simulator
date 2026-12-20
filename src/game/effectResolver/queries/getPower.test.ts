import { Card } from '@core-types';
import { describe, it, expect, vi } from 'vitest';
import { getPower } from './getPower';
import * as findCardContainerQueries from './findCardContainer';
import { createTestCard, createTestGameState } from '../../test/factories';
import { syncPassiveStatModifierFieldEffects } from '../passiveFieldEffects';

describe('getPower Query', () => {
  it.each(['0', '1'] as const)(
    'uses recorded ownership instead of a caller hint for player %s field and under cards',
    (owner) => {
      const opponent = owner === '0' ? '1' : '0';
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'owned-card',
        power: 4000,
        abilities: [
          {
            id: 'own-turn-bp',
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
          },
        ],
      });
      const field = owner === '0' ? G.playerField : G.playerTwoField;
      field.frontLine = [card];
      expect(getPower(card, G, opponent, opponent)).toBe(4000);
      expect(getPower(card, G, opponent, owner)).toBe(5000);

      const parent = createTestCard({
        gameCardId: 'parent',
        cardsUnder: [{ ...card, visibility: 'public' }],
      });
      field.frontLine = [parent];
      expect(getPower(card, G, opponent, opponent)).toBe(4000);
      expect(getPower(card, G, opponent, owner)).toBe(5000);
    },
  );

  it('should return base power when no GameState is provided', () => {
    const card = createTestCard({ power: 4000 });
    expect(getPower(card)).toBe(4000);
  });

  it('should include tempBP', () => {
    const card = {
      ...createTestCard({ power: 4000 }),
      tempBP: 1500,
    };
    expect(getPower(card)).toBe(5500);
  });

  it('should return base power when abilities are suppressed', () => {
    const G = createTestGameState();
    const card = createTestCard({
      power: 4000,
      abilities: [
        {
          id: 'passive',
          timing: 'duringYourTurn',
          actions: [{ type: 'modifyBP', amount: 1000 }],
        },
      ],
    });
    card.abilitiesSuppressed = true;
    G.playerField.frontLine = [card];
    expect(getPower(card, G, '0')).toBe(4000);
  });

  it('should apply duringYourTurn boost only on own turn', () => {
    const G = createTestGameState();
    const card = createTestCard({
      power: 4000,
      abilities: [
        {
          id: 'passive',
          timing: 'duringYourTurn',
          actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
        },
      ],
    });
    G.playerField.frontLine = [card];

    // Own turn (playerId: 0, turnPlayerId: 0)
    expect(getPower(card, G, '0', '0')).toBe(5000);

    // Opponent turn (playerId: 0, turnPlayerId: 1)
    expect(getPower(card, G, '0', '1')).toBe(4000);
  });

  it('should apply duringOpponentsTurn boost only on opponent turn', () => {
    const G = createTestGameState();
    const card = createTestCard({
      power: 4000,
      abilities: [
        {
          id: 'passive',
          timing: 'duringOpponentsTurn',
          actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
        },
      ],
    });
    G.playerField.frontLine = [card];

    // Own turn
    expect(getPower(card, G, '0', '0')).toBe(4000);

    // Opponent turn
    expect(getPower(card, G, '0', '1')).toBe(5000);
  });

  it('should use findCardContainer to find owner if playerId is missing', () => {
    const G = createTestGameState();
    const card = {
      ...createTestCard({ power: 4000 }),
      gameCardId: 'test-card',
      abilities: [
        {
          id: 'passive',
          timing: 'duringYourTurn',
          actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
        },
      ],
    } as Card;

    G.playerTwoField.frontLine = [card];
    G.playerId = '0';
    G.playerTwoId = '1';

    // Should find that card belongs to '1' and apply boost if it's '1's turn
    expect(getPower(card, G, undefined, '1')).toBe(5000);
    expect(getPower(card, G, undefined, '0')).toBe(4000);
  });

  it.each([undefined, '0', ''])(
    'looks up the live root container once when deriving field power (owner=%s)',
    (explicitOwner) => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'single-container-lookup', power: 4000 });
      G.playerField.frontLine = [card];
      const lookup = vi.spyOn(findCardContainerQueries, 'findCardContainer');

      try {
        expect(getPower(card, G, explicitOwner, '0')).toBe(4000);
        expect(lookup).toHaveBeenCalledTimes(1);
      } finally {
        lookup.mockRestore();
      }
    },
  );

  it('should use combatState to determine turn player', () => {
    const G = createTestGameState();
    const card = createTestCard({
      power: 4000,
      abilities: [
        {
          id: 'passive',
          timing: 'duringYourTurn',
          actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
        },
      ],
    });
    G.playerField.frontLine = [card];

    // Combat: Player 1 is attacking
    G.combatState = {
      attackerId: '1',
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 0,
      targetedPlayer: '0',
      snipeTargetIndex: null,
    };

    expect(getPower(card, G, '0')).toBe(4000);

    // Combat: Player 0 is attacking
    G.combatState.attackerId = '0';
    expect(getPower(card, G, '0')).toBe(5000);
  });

  it('visual bug test', () => {
    const G = createTestGameState();
    const card = createTestCard({
      power: 4000,
      abilities: [
        {
          id: 'passive',
          timing: 'duringYourTurn',
          actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
        },
      ],
    });
    const card2 = createTestCard({
      power: 4000,
      abilities: [
        {
          id: 'passive',
          timing: 'duringYourTurn',
          actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
        },
      ],
    });
    G.playerField.frontLine = [card];
    G.playerTwoField.frontLine = [card2];

    // Own turn (playerId: 0, turnPlayerId: 0)
    expect(getPower(card, G, '0', '0')).toBe(5000);
    expect(getPower(card2, G, '1', '0')).toBe(4000);
  });

  describe('Zone-based Passive Bonuses', () => {
    it('should NOT apply passive bonuses if the card is in the sideline', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'test-card',
        power: 4000,
        abilities: [
          {
            id: 'passive',
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
          },
        ],
      });
      G.playerField.sidelined = [card];
      G.activeResolution = { playerId: '0', sourceCardId: 'none' };

      expect(getPower(card, G, '0')).toBe(4000);
    });

    it('should apply passive bonuses to an under-card whose parent is on the field', () => {
      const G = createTestGameState();
      const parent = createTestCard({ gameCardId: 'parent-card' });
      const card = createTestCard({
        gameCardId: 'test-card',
        power: 4000,
        abilities: [
          {
            id: 'passive',
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
          },
        ],
      });
      parent.cardsUnder = [{ ...card, visibility: 'public' }];
      G.playerField.frontLine = [parent];
      G.activeResolution = { playerId: '0', sourceCardId: 'none' };

      // The raid base is under a unit that *is* on the field: its effective BP
      // still sees field passives (see #342). Its zone is still 'under' for
      // targeting/combat.
      expect(getPower(card, G, '0')).toBe(5000);
    });

    it('should NOT apply passive bonuses to an under-card whose parent is off the field', () => {
      const G = createTestGameState();
      const parent = createTestCard({ gameCardId: 'parent-card' });
      const card = createTestCard({
        gameCardId: 'test-card',
        power: 4000,
        abilities: [
          {
            id: 'passive',
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
          },
        ],
      });
      parent.cardsUnder = [{ ...card, visibility: 'public' }];
      G.playerField.sidelined = [parent];
      G.activeResolution = { playerId: '0', sourceCardId: 'none' };

      expect(getPower(card, G, '0')).toBe(4000);
    });

    it('stops applying a duringYourTurn passive to an under-card once the turn passes', () => {
      const G = createTestGameState();
      const parent = createTestCard({ gameCardId: 'parent-card' });
      const card = createTestCard({
        gameCardId: 'test-card',
        power: 4000,
        abilities: [
          {
            id: 'passive',
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
          },
        ],
      });
      parent.cardsUnder = [{ ...card, visibility: 'public' }];
      G.playerField.frontLine = [parent];
      G.activeResolution = { playerId: '0', sourceCardId: 'none' };

      // Live board tracking, not a raid-time snapshot (see #342): the passive
      // follows the turn for the under-card just as it does on the field.
      expect(getPower(card, G, '0', '0')).toBe(5000);
      expect(getPower(card, G, '0', '1')).toBe(4000);
    });

    it('uses the host line to filter zone-scoped BP auras for under-cards', () => {
      const G = createTestGameState();
      const source = createTestCard({
        gameCardId: 'aura-source',
        name: 'Aura',
        power: 3000,
        abilities: [
          {
            id: 'aura',
            timing: 'duringYourTurn',
            actions: [
              {
                type: 'modifyBP',
                target: 'all',
                amount: 500,
                restrictions: { targetField: 'self', type: 'character', zones: ['frontLine'] },
              },
            ],
          },
        ],
      });
      const parent = createTestCard({ gameCardId: 'parent-card', power: 3000 });
      const card = createTestCard({ gameCardId: 'test-card', power: 4000 });
      parent.cardsUnder = [{ ...card, visibility: 'public' }];
      G.playerField.frontLine = [source, parent];
      syncPassiveStatModifierFieldEffects(G, source, '0');

      expect(getPower(card, G, '0', '0')).toBe(4500);

      G.playerField.frontLine = [source];
      G.playerField.energyLine = [parent];
      expect(getPower(card, G, '0', '0')).toBe(4000);
    });

    it('should apply passive bonuses if the card is in frontLine', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'test-card',
        power: 4000,
        abilities: [
          {
            id: 'passive',
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
          },
        ],
      });
      G.playerField.frontLine = [card];
      G.activeResolution = { playerId: '0', sourceCardId: 'none' };

      expect(getPower(card, G, '0')).toBe(5000);
    });

    it('should apply passive bonuses if the card is in energyLine', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'test-card',
        power: 4000,
        abilities: [
          {
            id: 'passive',
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
          },
        ],
      });
      G.playerField.energyLine = [card];
      G.activeResolution = { playerId: '0', sourceCardId: 'none' };

      expect(getPower(card, G, '0')).toBe(5000);
    });
  });

  describe('Field-wide BP stat modifiers', () => {
    function setupMageOneAura() {
      const G = createTestGameState();
      const source = createTestCard({
        gameCardId: 'auraOrigin-source',
        name: 'MageOne',
        power: 3500,
        isRaided: true,
        abilities: [
          {
            id: 'auraOrigin-auraRecipient-aura',
            timing: 'duringYourTurn',
            conditions: [
              { type: 'isRaided' },
              {
                type: 'cardExists',
                restrictions: {
                  name: 'MageTwo',
                  targetField: 'self',
                  zones: ['frontLine', 'energyLine'],
                },
              },
            ],
            actions: [
              {
                type: 'modifyBP',
                target: 'all',
                amount: 500,
                restrictions: {
                  targetField: 'self',
                  type: 'character',
                  zones: ['frontLine', 'energyLine'],
                },
              },
            ],
          },
        ],
      });
      const auraRecipient = createTestCard({ gameCardId: 'auraRecipient', name: 'MageTwo', power: 3000 });
      const ally = createTestCard({ gameCardId: 'ally', name: 'Ally', power: 2500 });
      const opponent = createTestCard({ gameCardId: 'opponent', name: 'Opponent', power: 3000 });

      G.playerField.frontLine = [source, auraRecipient, ally];
      G.playerTwoField.frontLine = [opponent];
      syncPassiveStatModifierFieldEffects(G, source, '0');

      return { G, source, auraRecipient, ally, opponent };
    }

    it('applies a source-owned BP aura to own field characters during your turn', () => {
      const { G, source, auraRecipient, ally, opponent } = setupMageOneAura();

      expect(getPower(source, G, '0', '0')).toBe(4000);
      expect(getPower(auraRecipient, G, '0', '0')).toBe(3500);
      expect(getPower(ally, G, '0', '0')).toBe(3000);
      expect(getPower(opponent, G, '1', '0')).toBe(3000);
    });

    it('does not apply a BP aura when the turn or live MageTwo condition is invalid', () => {
      const { G, ally } = setupMageOneAura();

      expect(getPower(ally, G, '0', '1')).toBe(2500);
      G.playerField.frontLine = G.playerField.frontLine.filter(
        (card) => card.gameCardId !== 'auraRecipient',
      );
      expect(getPower(ally, G, '0', '0')).toBe(2500);
    });

    it('does not apply stale or source-suppressed BP auras', () => {
      const { G, source, ally } = setupMageOneAura();

      source.suppressedTimings = ['duringYourTurn'];
      expect(getPower(ally, G, '0', '0')).toBe(2500);

      source.suppressedTimings = [];
      G.playerField.frontLine = G.playerField.frontLine.filter(
        (card) => card.gameCardId !== 'auraOrigin-source',
      );
      G.playerField.sidelined.push(source);
      expect(getPower(ally, G, '0', '0')).toBe(2500);
    });

    it('still applies incoming BP auras to recipients with suppressed abilities', () => {
      const { G, ally } = setupMageOneAura();
      ally.abilitiesSuppressed = true;

      expect(getPower(ally, G, '0', '0')).toBe(3000);
    });
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createTestGameState,
  createTestCard,
  createTestTriggerBuffer,
  createTestAbility,
  createTestField,
} from '../test/factories';
import { orchestration } from './start';
import { EffectResolver } from '../effectResolver';
import { projectLegacyResolvedEffects } from '../attributes/projectLegacyResolvedAttributes';
import { hasNullifyImpact } from '../effectResolver/queries/cardKeywords';

vi.mock('../effectResolver', async () => {
  const actual = await vi.importActual<typeof import('../effectResolver')>('../effectResolver');
  return {
    ...actual,
    EffectResolver: {
      ...actual.EffectResolver,
      triggerAbilities: vi.fn(),
      updateEnergyAvailable: vi.fn(),
    },
  };
});

describe('start moves', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('orchestration.processStartOfTurn', () => {
    it('sets stage to main and resets turn history', () => {
      const G = createTestGameState();
      G.turnHistory.sidelinedThisTurn = true;
      G.turnHistory.attackCountByPlayer = { '0': 2 };

      orchestration.processStartOfTurn(G, '0', 2);

      expect(G.stage).toBe('main');
      expect(G.turnHistory.sidelinedThisTurn).toBe(false);
      expect(G.turnHistory.canApDraw).toBe(true);
      expect(G.turnHistory.canMoveCards).toBe(true);
      expect(G.turnHistory.attackCountByPlayer).toEqual({});
    });

    it('calculates 1 AP for Turn 2 (Game Turn 1, P1)', () => {
      const G = createTestGameState();
      G.playerId = '0';

      orchestration.processStartOfTurn(G, '0', 2);

      expect(G.playerField.apAvailable).toBe(1);
      expect(G.playerField.apLine[0].isAvailable).toBe(true);
      expect(G.playerField.apLine[1].isAvailable).toBe(false);
    });

    it('calculates 2 AP for Turn 3 (Game Turn 2, P2)', () => {
      const G = createTestGameState();
      G.playerId = '0';
      G.playerTwoId = '1';

      orchestration.processStartOfTurn(G, '1', 3);

      expect(G.playerTwoField.apAvailable).toBe(2);
      expect(G.playerTwoField.apLine[0].isAvailable).toBe(true);
      expect(G.playerTwoField.apLine[1].isAvailable).toBe(true);
    });

    it('calculates 2 AP for Turn 3 when player one chose to go second', () => {
      const G = createTestGameState();
      G.playerId = '0';
      G.playerTwoId = '1';
      G.preGame = {
        p1HighLow: 'high',
        winner: '0',
        firstPlayer: '1',
        turnOrderConfigured: true,
      };

      orchestration.processStartOfTurn(G, '0', 3);

      expect(G.playerField.apAvailable).toBe(2);
      expect(G.playerField.apLine[0].isAvailable).toBe(true);
      expect(G.playerField.apLine[1].isAvailable).toBe(true);
    });

    it('calculates 2 AP for Turn 4 (Round 2)', () => {
      const G = createTestGameState();

      orchestration.processStartOfTurn(G, '0', 4);

      expect(G.playerField.apAvailable).toBe(2);
    });

    it('caps AP at 3', () => {
      const G = createTestGameState();

      // Turn 8 -> Game Turn 7 -> Round 4
      orchestration.processStartOfTurn(G, '0', 8);

      expect(G.playerField.apAvailable).toBe(3);
    });

    it('does not draw on game turn 1 (Turn 2)', () => {
      const G = createTestGameState();
      G.playerField.deck = [createTestCard()];
      G.playerField.hand = [];

      orchestration.processStartOfTurn(G, '0', 2);

      expect(G.playerField.hand).toHaveLength(0);
    });

    it('awards the opponent the game when the normal turn draw starts from an empty deck', () => {
      const G = createTestGameState();
      G.playerField.deck = [];

      orchestration.processStartOfTurn(G, '0', 3);

      expect(G.pendingGameEnd).toEqual({ winner: '1', reason: 'deckDepleted' });
    });

    it('draws on game turn 2+ (Turn 3+)', () => {
      const G = createTestGameState();
      G.playerField.deck = [createTestCard()];
      G.playerField.hand = [];

      orchestration.processStartOfTurn(G, '0', 3);

      expect(G.playerField.hand).toHaveLength(1);
      expect(G.turnHistory.events).toContainEqual({
        type: 'cardsDrawn',
        playerId: '0',
        count: 1,
        reason: 'turnStart',
        drawnCards: [{ name: 'Test Card', baseRequiredEnergy: 0 }],
      });
    });

    it('reduces restForDuration on field cards', () => {
      const G = createTestGameState();
      const card = createTestCard({ restForDuration: 2 });
      G.playerField.frontLine = [card];

      orchestration.processStartOfTurn(G, '0', 4);

      expect(card.restForDuration).toBe(1);
    });

    it('does not reduce restForDuration when automatic ready is restricted', () => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'void-source' });
      const target = createTestCard({ gameCardId: 'locked-target', restForDuration: 2 });
      G.playerTwoField.energyLine = [source];
      G.playerField.frontLine = [target];
      G.fieldEffects = [
        {
          type: 'stateChangeRestriction',
          restrictionKind: 'preventAutomaticReady',
          sourceCardId: source.gameCardId,
          playerId: '1',
          targetCardId: target.gameCardId,
          targetOwner: '0',
          fromState: 'resting',
          toState: 'active',
          duringPhases: ['start'],
          duration: 'whileSourceOnField',
        },
      ];

      orchestration.processStartOfTurn(G, '0', 4);

      expect(target.restForDuration).toBe(2);
    });

    it('calls updateEnergyAvailable', () => {
      const G = createTestGameState();

      orchestration.processStartOfTurn(G, '0', 4);

      expect(G.turnPlayerId).toBe('0');
      expect(EffectResolver.updateEnergyAvailable).toHaveBeenNthCalledWith(
        1,
        G,
        G.playerField,
        '0',
      );
      expect(EffectResolver.updateEnergyAvailable).toHaveBeenNthCalledWith(
        2,
        G,
        G.playerTwoField,
        '1',
      );
    });

    it('sets the turn player before start-of-turn triggers', () => {
      const G = createTestGameState();
      let observedTurnPlayerId: string | undefined;
      vi.mocked(EffectResolver.triggerAbilities).mockImplementationOnce((gameState) => {
        observedTurnPlayerId = gameState.turnPlayerId;
        return false;
      });

      orchestration.processStartOfTurn(G, '1', 3);

      expect(observedTurnPlayerId).toBe('1');
      expect(EffectResolver.triggerAbilities).toHaveBeenCalledWith(
        G,
        'onTurnStart',
        { playerId: '1' },
        [],
        true,
      );
    });

    it('opens Draw after start-of-turn setup without dispatching Main entry', () => {
      const G = createTestGameState();

      orchestration.processStartOfTurn(G, '0', 2);

      expect(G.turnPhase).toBe('draw');
      expect(
        vi.mocked(EffectResolver.triggerAbilities).mock.calls.map((call) => call[1]),
      ).not.toContain('onMainPhaseStart');
    });

    it('restores an opponent field continuous keyword for the active player turn', () => {
      const nullifyImpactDefender = createTestCard({
        gameCardId: 'raided-nullify-defender',
        isRaided: true,
        abilities: [
          {
            id: 'continuous-raided-nullify-impact',
            timing: 'continuous',
            conditions: [{ type: 'isRaided' }],
            actions: [{ type: 'gainKeyword', target: 'self', keyword: 'nullifyImpact' }],
          },
        ],
      });
      const G = createTestGameState({
        playerField: createTestField({ frontLine: [nullifyImpactDefender] }),
      });

      orchestration.processStartOfTurn(G, '1', 3);

      expect(hasNullifyImpact(nullifyImpactDefender, G, '1')).toBe(true);
      expect(nullifyImpactDefender.tempKeywords.nullifyImpact).toBeUndefined();
      expect(
        projectLegacyResolvedEffects(G, '1').playerField.frontLine[0].tempKeywords.nullifyImpact,
      ).toMatchObject({ value: 1 });
    });

    it('returns true if triggerBuffer has entries after triggering abilities', () => {
      const G = createTestGameState();
      vi.mocked(EffectResolver.triggerAbilities).mockImplementationOnce((state) => {
        state.triggerBuffer = [createTestTriggerBuffer()];
        return true;
      });

      const result = orchestration.processStartOfTurn(G, '0', 4);

      expect(result).toBe(true);
      expect(G.postResolutionAction).toEqual({
        type: 'openDrawWindow',
        playerId: '0',
      });
      expect(EffectResolver.triggerAbilities).toHaveBeenCalledTimes(1);
      expect(EffectResolver.triggerAbilities).toHaveBeenCalledWith(
        G,
        'onTurnStart',
        { playerId: '0' },
        [],
        true,
      );
    });

    it('Player 2 symmetry test', () => {
      const G = createTestGameState();
      G.playerId = '0';
      G.playerTwoId = '1';

      orchestration.processStartOfTurn(G, '1', 4);

      expect(G.stage).toBe('main');
    });

    it('clears untilStartOfNextTurn field effects for the current player only', () => {
      const G = createTestGameState();
      G.fieldEffects = [
        {
          type: 'targetingProtection',
          targetRestrictions: { cardId: ['t1'] },
          protection: [],
          sourceCardId: 's1',
          playerId: '0',
          duration: 'untilStartOfNextTurn',
        },
        {
          type: 'targetingProtection',
          targetRestrictions: { cardId: ['t2'] },
          protection: [],
          sourceCardId: 's2',
          playerId: '1',
          duration: 'untilStartOfNextTurn',
        },
      ];

      orchestration.processStartOfTurn(G, '0', 4);

      expect(G.fieldEffects).toHaveLength(1);
      expect(G.fieldEffects[0].playerId).toBe('1');
    });

    it('clears untilStartOfNextTurn temp abilities for the current player only', () => {
      const currentPlayerCard = createTestCard({
        tempAbilities: [
          createTestAbility({
            id: 'current-player-tax',
            timing: 'continuous',
            actions: [],
            duration: 'untilStartOfNextTurn',
          }),
        ],
      });
      const otherPlayerCard = createTestCard({
        tempAbilities: [
          createTestAbility({
            id: 'other-player-tax',
            timing: 'continuous',
            actions: [],
            duration: 'untilStartOfNextTurn',
          }),
        ],
      });
      const G = createTestGameState({
        playerField: createTestField({
          frontLine: [currentPlayerCard],
        }),
        playerTwoField: createTestField({
          frontLine: [otherPlayerCard],
        }),
      });

      orchestration.processStartOfTurn(G, '0', 4);

      expect(currentPlayerCard.tempAbilities).toEqual([]);
      expect(otherPlayerCard.tempAbilities).toHaveLength(1);
      expect(otherPlayerCard.tempAbilities?.[0].id).toBe('other-player-tax');
    });

    it('clears untilStartOfNextTurn BP effects created by the current player across both fields', () => {
      const opponentTarget = createTestCard({
        gameCardId: 'opponent-bp-target',
        tempBP: -1000,
        tempBPEffects: [
          {
            amount: -1000,
            duration: 'untilStartOfNextTurn',
            sourcePlayerId: '0',
          },
        ],
      });
      const currentPlayerTarget = createTestCard({
        gameCardId: 'current-player-bp-target',
        tempBP: 1000,
        tempBPEffects: [
          {
            amount: 1000,
            duration: 'untilStartOfNextTurn',
            sourcePlayerId: '1',
          },
        ],
      });
      const G = createTestGameState({
        playerField: createTestField({
          frontLine: [currentPlayerTarget],
        }),
        playerTwoField: createTestField({
          frontLine: [opponentTarget],
        }),
      });

      orchestration.processStartOfTurn(G, '0', 4);

      expect(opponentTarget.tempBP).toBe(0);
      expect(opponentTarget.tempBPEffects).toEqual([]);
      expect(currentPlayerTarget.tempBP).toBe(1000);
      expect(currentPlayerTarget.tempBPEffects).toEqual([
        {
          amount: 1000,
          duration: 'untilStartOfNextTurn',
          sourcePlayerId: '1',
        },
      ]);
    });

    it('clears untilStartOfNextTurn suppression effects created by the current player across both fields', () => {
      const currentPlayerTarget = createTestCard({
        suppressionEffects: [
          { duration: 'untilStartOfNextTurn', playerId: '0' },
          { duration: 'untilStartOfNextTurn', playerId: '1' },
        ],
      });
      const otherPlayerTarget = createTestCard({
        suppressionEffects: [
          {
            duration: 'untilStartOfNextTurn',
            suppressedTimings: ['continuous'],
            playerId: '0',
          },
        ],
      });
      const G = createTestGameState({
        playerField: createTestField({
          frontLine: [currentPlayerTarget],
        }),
        playerTwoField: createTestField({
          frontLine: [otherPlayerTarget],
        }),
      });

      orchestration.processStartOfTurn(G, '0', 4);

      expect(currentPlayerTarget.suppressionEffects).toEqual([
        { duration: 'untilStartOfNextTurn', playerId: '1' },
      ]);
      expect(otherPlayerTarget.suppressionEffects).toEqual([]);
    });

    it('clears untilStartOfNextTurn tempKeywords created by the current player across both fields', () => {
      const currentPlayerTarget = createTestCard({
        tempKeywords: {
          doubleBlock: {
            name: 'doubleBlock',
            value: 1,
            duration: 'untilStartOfNextTurn',
            sourcePlayerId: '0',
          },
          nullifyImpact: {
            name: 'nullifyImpact',
            value: 1,
            duration: 'untilStartOfNextTurn',
            sourcePlayerId: '1',
          },
        },
      });
      const otherPlayerTarget = createTestCard({
        tempKeywords: {
          cantBeBlockedBpMin: {
            name: 'cantBeBlockedBpMin',
            value: 4000,
            duration: 'untilStartOfNextTurn',
            sourcePlayerId: '0',
          },
        },
      });
      const G = createTestGameState({
        playerField: createTestField({ frontLine: [currentPlayerTarget] }),
        playerTwoField: createTestField({ frontLine: [otherPlayerTarget] }),
      });

      orchestration.processStartOfTurn(G, '0', 4);

      expect(currentPlayerTarget.tempKeywords.doubleBlock).toBeUndefined();
      expect(currentPlayerTarget.tempKeywords.nullifyImpact).toBeDefined();
      expect(otherPlayerTarget.tempKeywords.cantBeBlockedBpMin).toBeUndefined();
    });
  });
});

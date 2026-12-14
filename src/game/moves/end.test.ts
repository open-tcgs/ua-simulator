import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createTestGameState,
  createTestCard,
  createTestField,
  createTestAbility,
} from '../test/factories';
import { processEndOfTurn, removeCardsFromHand, orchestration } from './end';
import { orchestration as startOrchestration } from './start';
import * as effectResolver from '../effectResolver';

vi.mock('../effectResolver', async () => {
  const actual = await vi.importActual<typeof import('../effectResolver')>('../effectResolver');
  return {
    ...actual,
    triggerAbilities: vi.fn(),
  };
});

describe('end moves', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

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

  describe('processEndOfTurn', () => {
    it('reduces restForDuration and clears temporary stats on both fields', () => {
      const card1 = createTestCard({
        restForDuration: 1,
        tempBP: 1000,
        tempKeywords: { snipe: { name: 'snipe', value: 1 } },
      });
      const card2 = createTestCard({ restForDuration: 1, tempBP: 1000, tempEnergyGeneration: 1 });
      const p1Field = createTestField({ hand: [], frontLine: [card1], energyLine: [] });
      const p2Field = createTestField({ hand: [], frontLine: [], energyLine: [card2] });

      processEndOfTurn(p1Field, p2Field);
      expect(card1.restForDuration).toBe(0);
      expect(card1.tempBP).toBe(0);
      expect(card1.tempKeywords).toEqual({});

      expect(card2.restForDuration).toBe(1);
      expect(card2.tempBP).toBe(0);
      expect(card2.tempEnergyGeneration).toBe(0);
    });

    it('only consumes frozen duration when that card owner ends their turn', () => {
      const frozen = createTestCard({ restForDuration: 2 });
      const currentField = createTestField({ hand: [], frontLine: [] });
      const opponentField = createTestField({ hand: [], frontLine: [frozen] });

      processEndOfTurn(currentField, opponentField);
      expect(frozen.restForDuration).toBe(2);

      processEndOfTurn(opponentField, currentField);
      expect(frozen.restForDuration).toBe(1);
    });

    it('preserves opponent BP changes that last until the next turn', () => {
      const card = createTestCard({
        tempBP: -2000,
        tempBPEffects: [{ amount: -2000, duration: 'untilStartOfNextTurn' }],
      });
      const p1Field = createTestField({ hand: [], frontLine: [] });
      const p2Field = createTestField({ hand: [], frontLine: [card] });

      processEndOfTurn(p1Field, p2Field);

      expect(card.tempBP).toBe(-2000);
      expect(card.tempBPEffects).toEqual([{ amount: -2000, duration: 'untilStartOfNextTurn' }]);

      processEndOfTurn(p2Field, p1Field);

      expect(card.tempBP).toBe(0);
      expect(card.tempBPEffects).toEqual([]);
    });

    it('preserves own BP changes until the source player starts their next turn', () => {
      const card = createTestCard({
        gameCardId: 'own-buff',
        tempBP: 1000,
        tempBPEffects: [
          {
            amount: 1000,
            duration: 'untilStartOfNextTurn',
            sourcePlayerId: '0',
          } as never,
        ],
      });
      const G = createTestGameState({
        playerField: createTestField({ frontLine: [card] }),
        playerTwoField: createTestField({ frontLine: [] }),
      });

      orchestration.performEndTurn(G, '0');

      expect(card.tempBP).toBe(1000);
      expect(card.tempBPEffects).toEqual([
        {
          amount: 1000,
          duration: 'untilStartOfNextTurn',
          sourcePlayerId: '0',
        },
      ]);

      startOrchestration.processStartOfTurn(G, '1', 2);
      expect(card.tempBP).toBe(1000);

      orchestration.performEndTurn(G, '1');
      expect(card.tempBP).toBe(1000);

      startOrchestration.processStartOfTurn(G, '0', 3);
      expect(card.tempBP).toBe(0);
      expect(card.tempBPEffects).toEqual([]);
    });

    it('preserves tempKeywords with duration untilStartOfNextTurn until the source player starts their next turn', () => {
      const card = createTestCard({
        gameCardId: 'kw-defender',
        tempKeywords: {
          snipe: { name: 'snipe', value: 1 },
          doubleBlock: {
            name: 'doubleBlock',
            value: 1,
            grantedValue: 1,
            duration: 'untilStartOfNextTurn',
            sourcePlayerId: '0',
          },
        },
      });
      const G = createTestGameState({
        playerField: createTestField({ frontLine: [card] }),
        playerTwoField: createTestField({ frontLine: [] }),
      });

      orchestration.performEndTurn(G, '0');
      expect(card.tempKeywords.snipe).toBeUndefined();
      expect(card.tempKeywords.doubleBlock).toMatchObject({
        name: 'doubleBlock',
        value: 1,
        duration: 'untilStartOfNextTurn',
        sourcePlayerId: '0',
      });

      startOrchestration.processStartOfTurn(G, '1', 2);
      expect(card.tempKeywords.doubleBlock).toBeDefined();

      orchestration.performEndTurn(G, '1');
      expect(card.tempKeywords.doubleBlock).toBeDefined();

      startOrchestration.processStartOfTurn(G, '0', 3);
      expect(card.tempKeywords.doubleBlock).toBeUndefined();
    });

    it('clears abilitiesSuppressed and suppressedTimings', () => {
      const card = createTestCard({ abilitiesSuppressed: true, suppressedTimings: ['onPlayed'] });
      const p1Field = createTestField({ frontLine: [card] });
      const p2Field = createTestField({});

      processEndOfTurn(p1Field, p2Field);

      expect(card.abilitiesSuppressed).toBe(false);
      expect(card.suppressedTimings).toEqual([]);
    });

    it('clears turn suppression effects and preserves untilStartOfNextTurn suppression effects', () => {
      const card = createTestCard({
        suppressionEffects: [
          { duration: 'turn', playerId: '0' },
          {
            duration: 'untilStartOfNextTurn',
            suppressedTimings: ['continuous'],
            playerId: '0',
          },
        ],
      });
      const p1Field = createTestField({ frontLine: [card] });
      const p2Field = createTestField({});

      processEndOfTurn(p1Field, p2Field);

      expect(card.suppressionEffects).toEqual([
        {
          duration: 'untilStartOfNextTurn',
          suppressedTimings: ['continuous'],
          playerId: '0',
        },
      ]);
    });

    it('does not reduce restForDuration when automatic ready is restricted', () => {
      const source = createTestCard({ gameCardId: 'void-source' });
      const target = createTestCard({ gameCardId: 'locked-target', restForDuration: 2 });
      const G = createTestGameState({
        playerField: createTestField({ hand: [], frontLine: [target] }),
        playerTwoField: createTestField({ hand: [], energyLine: [source] }),
        fieldEffects: [
          {
            type: 'stateChangeRestriction',
            restrictionKind: 'preventAutomaticReady',
            sourceCardId: source.gameCardId,
            playerId: '1',
            targetCardId: target.gameCardId,
            targetOwner: '0',
            fromState: 'resting',
            toState: 'active',
            duringPhases: ['end'],
            duration: 'whileSourceOnField',
          },
        ],
      });

      processEndOfTurn(G.playerField, G.playerTwoField, G, '0', '1');

      expect(target.restForDuration).toBe(2);
    });

    it('preserves temp abilities that last untilStartOfNextTurn or are permanent', () => {
      const card = createTestCard({
        tempAbilities: [
          createTestAbility({
            id: 'turn-tax',
            timing: 'continuous',
            actions: [],
            duration: 'turn',
          }),
          createTestAbility({
            id: 'next-turn-tax',
            timing: 'continuous',
            actions: [],
            duration: 'untilStartOfNextTurn',
          }),
          createTestAbility({
            id: 'copied-base-ability',
            timing: 'onAttack',
            actions: [],
            duration: 'permanent',
          }),
        ],
      });
      const p1Field = createTestField({ frontLine: [card] });
      const p2Field = createTestField({});

      processEndOfTurn(p1Field, p2Field);

      expect(card.tempAbilities?.map((ability) => ability.id)).toEqual([
        'next-turn-tax',
        'copied-base-ability',
      ]);
    });

    it('returns true if hand size <= 8', () => {
      const p1Field = createTestField({ hand: new Array(8).fill(createTestCard()) });
      const p2Field = createTestField({ hand: [], frontLine: [], energyLine: [] });
      expect(processEndOfTurn(p1Field, p2Field)).toBe(true);
    });

    it('returns false if hand size > 8', () => {
      const p1Field = createTestField({ hand: new Array(9).fill(createTestCard()) });
      const p2Field = createTestField({ hand: [], frontLine: [], energyLine: [] });
      expect(processEndOfTurn(p1Field, p2Field)).toBe(false);
    });

    it('uses the supplied max hand size threshold', () => {
      const p1Field = createTestField({ hand: new Array(15).fill(createTestCard()) });
      const p2Field = createTestField({ hand: [], frontLine: [], energyLine: [] });
      expect(processEndOfTurn(p1Field, p2Field, undefined, undefined, undefined, 15)).toBe(true);
    });
  });

  describe('removeCardsFromHand', () => {
    it('removes cards until hand size is 8 and adds to removal', () => {
      const hand = Array.from({ length: 10 }, (_, i) => createTestCard({ gameCardId: `c${i}` }));
      const field = createTestField({ hand, removal: [] });

      removeCardsFromHand(field);

      expect(field.hand).toHaveLength(8);
      expect(field.removal).toHaveLength(2);
    });

    it('removes cards until the supplied max hand size', () => {
      const hand = Array.from({ length: 16 }, (_, i) => createTestCard({ gameCardId: `c${i}` }));
      const field = createTestField({ hand, removal: [] });

      removeCardsFromHand(field, 15);

      expect(field.hand).toHaveLength(15);
      expect(field.removal).toHaveLength(1);
    });
  });

  describe('orchestration.performEndTurn', () => {
    it('returns pendingAbilities: true if onTurnEnd triggers are found', () => {
      const G = createTestGameState();
      vi.mocked(effectResolver.triggerAbilities).mockReturnValue(true);

      const result = orchestration.performEndTurn(G, '0');

      expect('pendingAbilities' in result && result.pendingAbilities).toBe(true);
      expect(effectResolver.triggerAbilities).toHaveBeenCalledWith(G, 'onTurnEnd', {
        playerId: '0',
      });
    });

    it('sets G.stage to removeCardsFromHand if hand size > 8', () => {
      const G = createTestGameState();
      G.playerField.hand = new Array(9).fill(createTestCard());
      vi.mocked(effectResolver.triggerAbilities).mockReturnValue(false);

      const result = orchestration.performEndTurn(G, '0');

      expect(G.stage).toBe('removeCardsFromHand');
      expect('okToEndTurn' in result && result.okToEndTurn).toBe(false);
    });

    it('does not enter cleanup at 15 cards while the player controls a max hand size modifier', () => {
      const G = createTestGameState();
      G.playerField.frontLine = [createMaxHandSizeCard(15)];
      G.playerField.hand = new Array(15).fill(createTestCard());
      vi.mocked(effectResolver.triggerAbilities).mockReturnValue(false);

      const result = orchestration.performEndTurn(G, '0');

      expect(G.stage).not.toBe('removeCardsFromHand');
      expect('okToEndTurn' in result && result.okToEndTurn).toBe(true);
    });

    it('enters cleanup above 15 cards while the player controls a max hand size modifier', () => {
      const G = createTestGameState();
      G.playerField.energyLine = [createMaxHandSizeCard(15)];
      G.playerField.hand = new Array(16).fill(createTestCard());
      vi.mocked(effectResolver.triggerAbilities).mockReturnValue(false);

      const result = orchestration.performEndTurn(G, '0');

      expect(G.stage).toBe('removeCardsFromHand');
      expect('okToEndTurn' in result && result.okToEndTurn).toBe(false);
    });

    it('ignores opponent max hand size modifiers for the active player cleanup check', () => {
      const G = createTestGameState();
      G.playerField.hand = new Array(9).fill(createTestCard());
      G.playerTwoField.frontLine = [createMaxHandSizeCard(15)];
      vi.mocked(effectResolver.triggerAbilities).mockReturnValue(false);

      const result = orchestration.performEndTurn(G, '0');

      expect(G.stage).toBe('removeCardsFromHand');
      expect('okToEndTurn' in result && result.okToEndTurn).toBe(false);
    });

    it('ignores inactive-zone max hand size modifiers for the active player cleanup check', () => {
      const G = createTestGameState();
      G.playerField.hand = [createMaxHandSizeCard(15), ...new Array(8).fill(createTestCard())];
      vi.mocked(effectResolver.triggerAbilities).mockReturnValue(false);

      const result = orchestration.performEndTurn(G, '0');

      expect(G.stage).toBe('removeCardsFromHand');
      expect('okToEndTurn' in result && result.okToEndTurn).toBe(false);
    });

    it('returns okToEndTurn: true if hand size <= 8', () => {
      const G = createTestGameState();
      G.playerField.hand = new Array(8).fill(createTestCard());
      vi.mocked(effectResolver.triggerAbilities).mockReturnValue(false);

      const result = orchestration.performEndTurn(G, '0');

      expect('okToEndTurn' in result && result.okToEndTurn).toBe(true);
    });

    it('should NOT clear untilStartOfNextTurn field effects', () => {
      const G = createTestGameState();
      G.fieldEffects.push({
        type: 'modifyEnergyGeneration',
        value: 1,
        targetRestrictions: {},
        sourceCardId: 'source',
        playerId: '0',
        duration: 'untilStartOfNextTurn',
      });
      G.fieldEffects.push({
        type: 'modifyEnergyGeneration',
        value: 1,
        targetRestrictions: {},
        sourceCardId: 'source',
        playerId: '0',
        duration: 'turn',
      });

      orchestration.performEndTurn(G, '0');

      expect(G.fieldEffects.length).toBe(1);
      expect(G.fieldEffects[0].duration).toBe('untilStartOfNextTurn');
    });

    it('Player 2 can end turn (Symmetry)', () => {
      const G = createTestGameState();
      G.playerTwoField.hand = new Array(9).fill(createTestCard());
      vi.mocked(effectResolver.triggerAbilities).mockReturnValue(false);

      orchestration.performEndTurn(G, '1');

      expect(G.stage).toBe('removeCardsFromHand');
    });
  });
});

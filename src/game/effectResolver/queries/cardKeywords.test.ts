import { describe, it, expect } from 'vitest';
import {
  getEffectiveMergedKeywordValue,
  canDeclareSnipe,
  hasNullifyImpact,
  hasSnipe,
  hasDoubleBlock,
  hasDoubleAttack,
  hasForceBlock,
  hasMustBlockIfAble,
  getCantBeBlockedBpMax,
  getCantBeBlockedBpMin,
  getCantBeBlockedEnergyMin,
  hasAttackFromEnergyLine,
  hasEffectiveKeyword,
} from './cardKeywords';
import { createTestCard, createTestGameState, createTestCombatState } from '../../test/factories';
import { handleCombatEnd } from '../logic/combat/stateHandlers/handleCombatEnd';

describe('cardKeywords queries', () => {
  it('offers the pending Snipe and expires only the attacking card’s grant', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      keywords: { impact: { name: 'impact', value: 1 } },
    });
    const ally = createTestCard({ gameCardId: 'ally' });
    G.playerField.frontLine = [attacker, ally];
    G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'opponent' })];
    const grant = {
      type: 'firstAttackKeyword',
      duration: 'turn',
      sourceCardId: 'event',
      playerId: '0',
      value: 1,
    } as const;
    G.fieldEffects = [
      { ...grant, targetCardId: 'attacker', keyword: 'snipe' as const },
      { ...grant, targetCardId: 'attacker', keyword: 'impact' as const },
      { ...grant, targetCardId: 'ally', keyword: 'snipe' as const },
    ];

    expect(canDeclareSnipe(attacker, G, '0')).toBe(true);
    expect(hasSnipe(attacker, G)).toBe(false);
    G.combatState.attackerId = '0';
    G.combatState.attackerCardId = attacker.gameCardId;
    G.turnHistory.attackCount[attacker.gameCardId] = 1;
    expect(hasSnipe(attacker, G)).toBe(true);
    expect(hasSnipe(ally, G)).toBe(false);
    expect(getEffectiveMergedKeywordValue(attacker, 'impact', G)).toBe(2);

    handleCombatEnd(G);

    expect(canDeclareSnipe(attacker, G, '0')).toBe(false);
    expect(canDeclareSnipe(ally, G, '0')).toBe(true);
    expect(getEffectiveMergedKeywordValue(attacker, 'impact', G)).toBe(1);
  });

  describe('getEffectiveMergedKeywordValue', () => {
    it('returns the merged value if G is not provided', () => {
      const card = createTestCard({
        keywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
        tempKeywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
      });
      const val = getEffectiveMergedKeywordValue(card, 'doubleAttack');
      expect(val).toBe(2);
    });

    it('returns 0 if card does not have the keyword', () => {
      const card = createTestCard();
      const val = getEffectiveMergedKeywordValue(card, 'doubleAttack');
      expect(val).toBe(0);
    });

    it('removes only printed keywords for base suppression even without game state', () => {
      const card = createTestCard({
        keywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
        tempKeywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
        suppressionEffects: [{ duration: 'turn', scope: 'base' }],
      });

      expect(getEffectiveMergedKeywordValue(card, 'doubleAttack')).toBe(1);
      expect(hasDoubleAttack(card)).toBe(true);
    });

    it('handles active keyword removal effect when G is provided', () => {
      const targetCard = createTestCard({
        gameCardId: 'target-card-id',
        keywords: { doubleAttack: { name: 'doubleAttack', value: 2 } },
      });
      const sourceCard = createTestCard({
        gameCardId: 'source-card-id',
        abilities: [
          {
            id: 'remove-ability-id',
            timing: 'continuous',
            actions: [],
          },
        ],
      });

      const G = createTestGameState({
        playerId: '0',
        playerTwoId: '1',
        playerField: {
          energyAvailable: 0,
          apAvailable: 0,
          apLine: [],
          deck: [],
          hand: [],
          sidelined: [],
          removal: [],
          life: [],
          frontLine: [sourceCard],
          energyLine: [],
        },
        playerTwoField: {
          energyAvailable: 0,
          apAvailable: 0,
          apLine: [],
          deck: [],
          hand: [],
          sidelined: [],
          removal: [],
          life: [],
          frontLine: [targetCard],
          energyLine: [],
        },
        fieldEffects: [
          {
            type: 'keywordRemoval',
            keyword: 'doubleAttack',
            count: 1,
            target: 'battleOpponent',
            sourceCardId: 'source-card-id',
            sourceAbilityId: 'remove-ability-id',
            sourceTiming: 'continuous',
            playerId: '0',
            duration: 'whileSourceOnField',
          },
        ],
        combatState: createTestCombatState({
          attackerId: '0',
          attackerIndex: 0,
          attackerZone: 'frontLine',
          blockerCardId: 'target-card-id',
        }),
      });

      // Target card has doubleAttack value of 2, minus 1 from keyword removal = 1
      const val = getEffectiveMergedKeywordValue(targetCard, 'doubleAttack', G, '0');
      expect(val).toBe(1);
    });

    it('handles infinite keyword removal effect when G is provided', () => {
      const targetCard = createTestCard({
        gameCardId: 'target-card-id',
        keywords: { doubleAttack: { name: 'doubleAttack', value: 2 } },
      });
      const sourceCard = createTestCard({
        gameCardId: 'source-card-id',
        abilities: [
          {
            id: 'remove-ability-id',
            timing: 'continuous',
            actions: [],
          },
        ],
      });

      const G = createTestGameState({
        playerId: '0',
        playerTwoId: '1',
        playerField: {
          energyAvailable: 0,
          apAvailable: 0,
          apLine: [],
          deck: [],
          hand: [],
          sidelined: [],
          removal: [],
          life: [],
          frontLine: [sourceCard],
          energyLine: [],
        },
        playerTwoField: {
          energyAvailable: 0,
          apAvailable: 0,
          apLine: [],
          deck: [],
          hand: [],
          sidelined: [],
          removal: [],
          life: [],
          frontLine: [targetCard],
          energyLine: [],
        },
        fieldEffects: [
          {
            type: 'keywordRemoval',
            keyword: 'doubleAttack',
            // count is undefined so it should default to POSITIVE_INFINITY removal
            target: 'battleOpponent',
            sourceCardId: 'source-card-id',
            sourceAbilityId: 'remove-ability-id',
            sourceTiming: 'continuous',
            playerId: '0',
            duration: 'whileSourceOnField',
          },
        ],
        combatState: createTestCombatState({
          attackerId: '0',
          attackerIndex: 0,
          attackerZone: 'frontLine',
          blockerCardId: 'target-card-id',
        }),
      });

      const val = getEffectiveMergedKeywordValue(targetCard, 'doubleAttack', G, '0');
      expect(val).toBe(0);
    });

    it('suppresses printed keywords through restriction-mode field effects', () => {
      const targetCard = createTestCard({
        gameCardId: 'target-card-id',
        keywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
      });
      const G = createTestGameState({
        playerId: '0',
        playerTwoId: '1',
        playerTwoField: {
          energyAvailable: 0,
          apAvailable: 0,
          apLine: [],
          deck: [],
          hand: [],
          sidelined: [],
          removal: [],
          life: [],
          frontLine: [targetCard],
          energyLine: [],
        },
        fieldEffects: [
          {
            type: 'keywordRemoval',
            targetMode: 'restriction',
            keyword: 'nullifyImpact',
            targetRestrictions: {
              targetField: 'opponent',
              zones: ['frontLine'],
              type: 'character',
            },
            sourceCardId: 'event-source',
            playerId: '0',
            duration: 'turn',
          },
        ],
      });

      expect(getEffectiveMergedKeywordValue(targetCard, 'nullifyImpact', G, '0')).toBe(0);
      expect(hasNullifyImpact(targetCard, G, '0')).toBe(false);
    });
  });

  describe('keyword helper functions', () => {
    it('verifies hasNullifyImpact works correctly', () => {
      const cardWithout = createTestCard();
      const cardWith = createTestCard({
        keywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
      });
      expect(hasNullifyImpact(cardWithout)).toBe(false);
      expect(hasNullifyImpact(cardWith)).toBe(true);
    });

    it('verifies hasSnipe works correctly', () => {
      const cardWithout = createTestCard();
      const cardWith = createTestCard({ keywords: { snipe: { name: 'snipe', value: 1 } } });
      expect(hasSnipe(cardWithout)).toBe(false);
      expect(hasSnipe(cardWith)).toBe(true);
    });

    it('verifies hasDoubleBlock works correctly', () => {
      const cardWithout = createTestCard();
      const cardWith = createTestCard({
        keywords: { doubleBlock: { name: 'doubleBlock', value: 1 } },
      });
      expect(hasDoubleBlock(cardWithout)).toBe(false);
      expect(hasDoubleBlock(cardWith)).toBe(true);
    });

    it('verifies hasDoubleAttack works correctly', () => {
      const cardWithout = createTestCard();
      const cardWith = createTestCard({
        keywords: { doubleAttack: { name: 'doubleAttack', value: 1 } },
      });
      expect(hasDoubleAttack(cardWithout)).toBe(false);
      expect(hasDoubleAttack(cardWith)).toBe(true);
    });

    it('verifies hasForceBlock works correctly', () => {
      const cardWithout = createTestCard();
      const cardWith = createTestCard({
        keywords: { forceBlock: { name: 'forceBlock', value: 1 } },
      });
      expect(hasForceBlock(cardWithout)).toBe(false);
      expect(hasForceBlock(cardWith)).toBe(true);
    });

    it('verifies hasMustBlockIfAble works correctly', () => {
      const cardWithout = createTestCard();
      const cardWith = createTestCard({
        keywords: { mustBlockIfAble: { name: 'mustBlockIfAble', value: 1 } },
      });
      expect(hasMustBlockIfAble(cardWithout)).toBe(false);
      expect(hasMustBlockIfAble(cardWith)).toBe(true);
    });

    it('verifies hasAttackFromEnergyLine works correctly', () => {
      const cardWithout = createTestCard();
      const cardWith = createTestCard({
        keywords: { attackFromEnergyLine: { name: 'attackFromEnergyLine', value: 1 } },
      });
      expect(hasAttackFromEnergyLine(cardWithout)).toBe(false);
      expect(hasAttackFromEnergyLine(cardWith)).toBe(true);
    });

    it('treats impact+ as satisfying a base Impact effective predicate', () => {
      const impactPlus = createTestCard({
        keywords: { 'impact+': { name: 'impact+', value: 1 } },
      });
      const baseImpact = createTestCard({
        keywords: { impact: { name: 'impact', value: 1 } },
      });

      expect(hasEffectiveKeyword(impactPlus, 'impact')).toBe(true);
      expect(hasEffectiveKeyword(baseImpact, 'impact+')).toBe(false);
    });
  });

  describe('preferred keyword selectors', () => {
    it('verifies getCantBeBlockedBpMax returns correct values', () => {
      const card = createTestCard({
        keywords: { cantBeBlockedBpMax: { name: 'cantBeBlockedBpMax', value: 3000 } },
        tempKeywords: { cantBeBlockedBpMax: { name: 'cantBeBlockedBpMax', value: 4000 } },
      });
      expect(getCantBeBlockedBpMax(card)).toBe(4000);
      const cardPrinted = createTestCard({
        keywords: { cantBeBlockedBpMax: { name: 'cantBeBlockedBpMax', value: 3000 } },
      });
      expect(getCantBeBlockedBpMax(cardPrinted)).toBe(3000);
    });

    it('verifies getCantBeBlockedBpMin returns correct values', () => {
      const card = createTestCard({
        keywords: { cantBeBlockedBpMin: { name: 'cantBeBlockedBpMin', value: 2000 } },
        tempKeywords: { cantBeBlockedBpMin: { name: 'cantBeBlockedBpMin', value: 2500 } },
      });
      expect(getCantBeBlockedBpMin(card)).toBe(2500);
      const cardPrinted = createTestCard({
        keywords: { cantBeBlockedBpMin: { name: 'cantBeBlockedBpMin', value: 2000 } },
      });
      expect(getCantBeBlockedBpMin(cardPrinted)).toBe(2000);
    });

    it('verifies getCantBeBlockedEnergyMin returns correct values', () => {
      const card = createTestCard({
        keywords: { cantBeBlockedEnergyMin: { name: 'cantBeBlockedEnergyMin', value: 2 } },
        tempKeywords: { cantBeBlockedEnergyMin: { name: 'cantBeBlockedEnergyMin', value: 3 } },
      });
      expect(getCantBeBlockedEnergyMin(card)).toBe(3);
      const cardPrinted = createTestCard({
        keywords: { cantBeBlockedEnergyMin: { name: 'cantBeBlockedEnergyMin', value: 2 } },
      });
      expect(getCantBeBlockedEnergyMin(cardPrinted)).toBe(2);
    });
  });
});

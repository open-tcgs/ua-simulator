import { describe, it, expect } from 'vitest';
import {
  syncPassiveStatModifierFieldEffects,
  getActiveBpStatModifierAmount,
  getActiveKeywordRemovalAmount,
} from './passiveFieldEffects';
import { createTestCard, createTestGameState, createTestCombatState } from '../test/factories';
import { FieldEffect, EffectAction } from '@core-types';
import { projectLegacyResolvedEffects } from '../attributes/projectLegacyResolvedAttributes';

describe('passiveFieldEffects', () => {
  describe('syncPassiveStatModifierFieldEffects', () => {
    it('derives BP and keyword descriptors without writing them to the match', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source-1',
        abilities: [
          {
            id: 'ability-bp',
            timing: 'continuous',
            actions: [{ type: 'modifyBP', target: 'all', amount: 500 }],
          },
          {
            id: 'ability-kw',
            timing: 'continuous',
            actions: [
              { type: 'removeKeyword', target: 'battleOpponent', keyword: 'damage+', count: 1 },
            ],
          },
        ],
      });

      // Populate existing effects
      const existingOtherSourceEffect: FieldEffect = {
        type: 'statModifier',
        stat: 'bp',
        amount: 1000,
        targetRestrictions: {},
        sourceCardId: 'other-source',
        sourceAbilityId: 'other-ability',
        sourceTiming: 'continuous',
        playerId: '0',
        duration: 'whileSourceOnField',
      };
      const existingOtherTypeEffect: FieldEffect = {
        type: 'playCostReduction',
        reduction: { energy: 1 },
        restrictions: {},
        sourceCardId: 'source-1',
        playerId: '0',
        duration: 'turn',
      };
      const staleEffectToCleanUp: FieldEffect = {
        type: 'statModifier',
        stat: 'bp',
        amount: 300,
        targetRestrictions: {},
        sourceCardId: 'source-1',
        sourceAbilityId: 'ability-bp',
        sourceTiming: 'continuous',
        playerId: '0',
        duration: 'whileSourceOnField',
      };

      G.fieldEffects = [existingOtherSourceEffect, existingOtherTypeEffect, staleEffectToCleanUp];
      G.playerField.frontLine = [sourceCard];

      const projected = projectLegacyResolvedEffects(G);
      expect(G.fieldEffects).toEqual([
        existingOtherSourceEffect,
        existingOtherTypeEffect,
        staleEffectToCleanUp,
      ]);
      expect(getActiveBpStatModifierAmount(G, sourceCard, '0')).toBe(500);
      expect(getActiveBpStatModifierAmount(projected, sourceCard, '0')).toBe(500);
      expect(projected.fieldEffects).toContainEqual(existingOtherTypeEffect);
      expect(projected.fieldEffects).not.toContainEqual(staleEffectToCleanUp);

      const newBpEffect = projected.fieldEffects.find(
        (e) => e.type === 'statModifier' && e.sourceCardId === 'source-1',
      );
      expect(newBpEffect).toBeDefined();
      if (newBpEffect && newBpEffect.type === 'statModifier') {
        expect(newBpEffect).toEqual({
          type: 'statModifier',
          stat: 'bp',
          amount: 500,
          targetRestrictions: {},
          conditions: [],
          sourceCardId: 'source-1',
          sourceAbilityId: 'ability-bp',
          sourceTiming: 'continuous',
          playerId: '0',
          duration: 'whileSourceOnField',
        });
      }

      expect(G.fieldEffects.some((effect) => effect.type === 'keywordRemoval')).toBe(false);
      const newKwEffect = projected.fieldEffects.find(
        (e) => e.type === 'keywordRemoval' && e.sourceCardId === 'source-1',
      );
      expect(newKwEffect).toBeDefined();
      if (newKwEffect && newKwEffect.type === 'keywordRemoval') {
        expect(newKwEffect).toEqual({
          type: 'keywordRemoval',
          keyword: 'damage+',
          count: 1,
          targetMode: 'battleOpponent',
          target: 'battleOpponent',
          conditions: [],
          sourceCardId: 'source-1',
          sourceAbilityId: 'ability-kw',
          sourceTiming: 'continuous',
          playerId: '0',
          duration: 'whileSourceOnField',
        });
      }
    });

    it('should throw an error if modifyBP action has no static amount/value', () => {
      const G = createTestGameState();
      const action: EffectAction = {
        type: 'modifyBP',
        target: 'all',
      };

      const sourceCard = createTestCard({
        gameCardId: 'source-1',
        abilities: [
          {
            id: 'invalid-bp',
            timing: 'continuous',
            actions: [action],
          },
        ],
      });

      G.playerField.frontLine = [sourceCard];
      expect(() => projectLegacyResolvedEffects(G)).toThrowError(
        'must use a static amount in the first implementation slice',
      );
    });

    it('should throw an error if an ability condition type is unsafe', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source-1',
        abilities: [
          {
            id: 'unsafe-ability',
            timing: 'continuous',
            conditions: [{ type: 'bpMin', value: 3000 }],
            actions: [{ type: 'modifyBP', target: 'all', amount: 500 }],
          },
        ],
      });

      G.playerField.frontLine = [sourceCard];
      expect(() => projectLegacyResolvedEffects(G)).toThrowError(
        'Unsupported stat-dependent field effect condition: bpMin',
      );
    });

    it('should throw an error if nested anyOf contains unsafe condition type', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source-1',
        abilities: [
          {
            id: 'unsafe-ability',
            timing: 'continuous',
            conditions: [
              {
                type: 'anyOf',
                conditions: [{ type: 'bpMin', value: 3000 }],
              },
            ],
            actions: [{ type: 'modifyBP', target: 'all', amount: 500 }],
          },
        ],
      });

      G.playerField.frontLine = [sourceCard];
      expect(() => projectLegacyResolvedEffects(G)).toThrowError(
        'Unsupported stat-dependent field effect condition: bpMin',
      );
    });

    it('should throw an error if condition restrictions contain unsafe key', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source-1',
        abilities: [
          {
            id: 'unsafe-ability',
            timing: 'continuous',
            conditions: [
              {
                type: 'cardExists',
                restrictions: {
                  bpMin: 4000,
                },
              },
            ],
            actions: [{ type: 'modifyBP', target: 'all', amount: 500 }],
          },
        ],
      });

      G.playerField.frontLine = [sourceCard];
      expect(() => projectLegacyResolvedEffects(G)).toThrowError(
        'Unsupported stat-dependent field effect restriction.',
      );
    });

    it('should throw an error if action restrictions contain unsafe key', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source-1',
        abilities: [
          {
            id: 'unsafe-action-restrictions',
            timing: 'continuous',
            actions: [
              {
                type: 'modifyBP',
                target: 'all',
                amount: 500,
                restrictions: {
                  bpMin: 4000,
                },
              },
            ],
          },
        ],
      });

      G.playerField.frontLine = [sourceCard];
      expect(() => projectLegacyResolvedEffects(G)).toThrowError(
        'Unsupported stat-dependent field effect restriction.',
      );
    });

    it('should throw an error if nested anyOf in restrictions contains unsafe key', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source-1',
        abilities: [
          {
            id: 'unsafe-action-restrictions',
            timing: 'continuous',
            actions: [
              {
                type: 'modifyBP',
                target: 'all',
                amount: 500,
                restrictions: {
                  anyOf: [{ name: 'MageTwo' }, { apMin: 1 }],
                },
              },
            ],
          },
        ],
      });

      G.playerField.frontLine = [sourceCard];
      expect(() => projectLegacyResolvedEffects(G)).toThrowError(
        'Unsupported stat-dependent field effect restriction.',
      );
    });
  });

  describe('getActiveBpStatModifierAmount', () => {
    it('should return 0 when G.fieldEffects is empty or missing', () => {
      const G = createTestGameState();
      const targetCard = createTestCard({ gameCardId: 'target' });
      expect(getActiveBpStatModifierAmount(G, targetCard, '0')).toBe(0);

      const key: string = 'fieldEffects';
      // @ts-expect-error - simulating missing fieldEffects at runtime
      delete G[key];
      expect(getActiveBpStatModifierAmount(G, targetCard, '0')).toBe(0);
    });

    it('should sum active BP modifiers for matching restrictions and timings', () => {
      const G = createTestGameState();
      const sourceCard1 = createTestCard({
        gameCardId: 'source-1',
        abilities: [
          {
            id: 'ability-1',
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', target: 'all', amount: 500 }],
          },
        ],
      });
      const sourceCard2 = createTestCard({
        gameCardId: 'source-2',
        abilities: [
          {
            id: 'ability-2',
            timing: 'duringOpponentsTurn',
            actions: [{ type: 'modifyBP', target: 'all', amount: 1000 }],
          },
        ],
      });
      const targetCard = createTestCard({ gameCardId: 'target' });

      // Put sources in frontLine
      G.playerField.frontLine = [sourceCard1, sourceCard2, targetCard];

      syncPassiveStatModifierFieldEffects(G, sourceCard1, '0');
      syncPassiveStatModifierFieldEffects(G, sourceCard2, '0');

      // During Player 0's turn (own turn)
      // Only source-1 (duringYourTurn) is active: 500
      expect(getActiveBpStatModifierAmount(G, targetCard, '0')).toBe(500);

      // During Player 1's turn (opponent's turn)
      // Only source-2 (duringOpponentsTurn) is active: 1000
      expect(getActiveBpStatModifierAmount(G, targetCard, '1')).toBe(1000);
    });

    it('should return 0 if source card is in an invalid container (sideline or under)', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source',
        abilities: [
          {
            id: 'ability',
            timing: 'continuous',
            actions: [{ type: 'modifyBP', target: 'all', amount: 500 }],
          },
        ],
      });
      const targetCard = createTestCard({ gameCardId: 'target' });

      syncPassiveStatModifierFieldEffects(G, sourceCard, '0');

      G.playerField.frontLine = [targetCard];
      G.playerField.sidelined = [sourceCard];

      // Sidelined source should not grant modifier
      expect(getActiveBpStatModifierAmount(G, targetCard, '0')).toBe(0);

      // Parent card in frontLine, source card is under it
      const parentCard = createTestCard({ gameCardId: 'parent' });
      parentCard.cardsUnder = [sourceCard];
      G.playerField.frontLine = [parentCard, targetCard];
      G.playerField.sidelined = [];

      // Source card under parent should not grant modifier
      expect(getActiveBpStatModifierAmount(G, targetCard, '0')).toBe(0);
    });

    it('should return 0 if the source ability is suppressed', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source',
        abilities: [
          {
            id: 'ability',
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', target: 'all', amount: 500 }],
          },
        ],
      });
      const targetCard = createTestCard({ gameCardId: 'target' });

      G.playerField.frontLine = [sourceCard, targetCard];
      syncPassiveStatModifierFieldEffects(G, sourceCard, '0');

      // Suppress the timing
      sourceCard.suppressedTimings = ['duringYourTurn'];
      expect(getActiveBpStatModifierAmount(G, targetCard, '0')).toBe(0);
    });

    it('should return 0 if the condition is not met', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source',
        abilities: [
          {
            id: 'ability',
            timing: 'continuous',
            conditions: [
              {
                type: 'cardExists',
                restrictions: {
                  name: 'SpecificAlly',
                  targetField: 'self',
                  zones: ['frontLine'],
                },
              },
            ],
            actions: [{ type: 'modifyBP', target: 'all', amount: 500 }],
          },
        ],
      });
      const targetCard = createTestCard({ gameCardId: 'target' });

      G.playerField.frontLine = [sourceCard, targetCard];
      syncPassiveStatModifierFieldEffects(G, sourceCard, '0');

      // Condition requires "SpecificAlly" which is missing
      expect(getActiveBpStatModifierAmount(G, targetCard, '0')).toBe(0);

      // Now add SpecificAlly
      const ally = createTestCard({ gameCardId: 'ally', name: 'SpecificAlly' });
      G.playerField.frontLine.push(ally);

      expect(getActiveBpStatModifierAmount(G, targetCard, '0')).toBe(500);
    });

    it('should respect recipient restrictions (e.g. targetField self vs opponent)', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source',
        abilities: [
          {
            id: 'ability',
            timing: 'continuous',
            actions: [
              {
                type: 'modifyBP',
                target: 'all',
                amount: 500,
                restrictions: {
                  targetField: 'self',
                },
              },
            ],
          },
        ],
      });
      const allyCard = createTestCard({ gameCardId: 'ally' });
      const opponentCard = createTestCard({ gameCardId: 'opponent' });

      G.playerField.frontLine = [sourceCard, allyCard];
      G.playerTwoField.frontLine = [opponentCard];

      syncPassiveStatModifierFieldEffects(G, sourceCard, '0');

      // Ally card (same player '0' as source effect) should get modifier
      expect(getActiveBpStatModifierAmount(G, allyCard, '0')).toBe(500);

      // Opponent card (player '1') should not get modifier
      expect(getActiveBpStatModifierAmount(G, opponentCard, '0')).toBe(0);
    });
  });

  describe('getActiveKeywordRemovalAmount', () => {
    it('should remove keywords only during combat against the battle opponent', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source',
        abilities: [
          {
            id: 'ability',
            timing: 'continuous',
            actions: [
              {
                type: 'removeKeyword',
                target: 'battleOpponent',
                keyword: 'damage+',
                count: 1,
              },
            ],
          },
        ],
      });
      const targetCard = createTestCard({ gameCardId: 'target' });

      G.playerField.frontLine = [sourceCard];
      G.playerTwoField.frontLine = [targetCard];

      syncPassiveStatModifierFieldEffects(G, sourceCard, '0');

      // No combat state setup, should return 0 removals
      expect(getActiveKeywordRemovalAmount(G, targetCard, 'damage+', '0')).toBe(0);

      // Setup combat state: Player 0 attacks with sourceCard
      G.combatState = createTestCombatState({
        attackerId: '0',
        attackerIndex: 0,
        attackerZone: 'frontLine',
        blockerCardId: 'target',
        targetedPlayer: '1',
      });

      // Target is blocker, source is attacker. targetCard should get keyword removal
      expect(getActiveKeywordRemovalAmount(G, targetCard, 'damage+', '0')).toBe(1);

      // Check wrong keyword
      expect(getActiveKeywordRemovalAmount(G, targetCard, 'snipe', '0')).toBe(0);

      // Target is not the blocker anymore
      G.combatState.blockerCardId = undefined;
      expect(getActiveKeywordRemovalAmount(G, targetCard, 'damage+', '0')).toBe(0);
    });

    it('should return Infinity if count is not specified in the action', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source',
        abilities: [
          {
            id: 'ability',
            timing: 'continuous',
            actions: [
              {
                type: 'removeKeyword',
                target: 'battleOpponent',
                keyword: 'damage+',
              },
            ],
          },
        ],
      });
      const targetCard = createTestCard({ gameCardId: 'target' });

      G.playerField.frontLine = [sourceCard];
      G.playerTwoField.frontLine = [targetCard];

      syncPassiveStatModifierFieldEffects(G, sourceCard, '0');

      G.combatState = createTestCombatState({
        attackerId: '0',
        attackerIndex: 0,
        attackerZone: 'frontLine',
        blockerCardId: 'target',
        targetedPlayer: '1',
      });

      expect(getActiveKeywordRemovalAmount(G, targetCard, 'damage+', '0')).toBe(
        Number.POSITIVE_INFINITY,
      );
    });

    it('should resolve opponent in energyLine combat when attackerZone is energyLine', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source',
        abilities: [
          {
            id: 'ability',
            timing: 'continuous',
            actions: [
              {
                type: 'removeKeyword',
                target: 'battleOpponent',
                keyword: 'damage+',
                count: 1,
              },
            ],
          },
        ],
      });
      const targetCard = createTestCard({ gameCardId: 'target' });

      G.playerField.energyLine = [sourceCard];
      G.playerTwoField.frontLine = [targetCard];

      syncPassiveStatModifierFieldEffects(G, sourceCard, '0');

      // Attacking from energyLine
      G.combatState = createTestCombatState({
        attackerId: '0',
        attackerIndex: 0,
        attackerZone: 'energyLine',
        blockerCardId: 'target',
        targetedPlayer: '1',
      });

      expect(getActiveKeywordRemovalAmount(G, targetCard, 'damage+', '0')).toBe(1);
    });

    it('should resolve battle opponent when targeted player frontLine is resolved via blockerIndex or snipeTargetIndex', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({
        gameCardId: 'source',
        abilities: [
          {
            id: 'ability',
            timing: 'continuous',
            actions: [
              {
                type: 'removeKeyword',
                target: 'battleOpponent',
                keyword: 'damage+',
                count: 1,
              },
            ],
          },
        ],
      });
      const targetCard = createTestCard({ gameCardId: 'target' });

      G.playerField.frontLine = [sourceCard];
      G.playerTwoField.frontLine = [targetCard]; // Index 0

      syncPassiveStatModifierFieldEffects(G, sourceCard, '0');

      G.combatState = createTestCombatState({
        attackerId: '0',
        attackerIndex: 0,
        attackerZone: 'frontLine',
        blockerIndex: 0, // points to targetCard
        targetedPlayer: '1',
      });

      expect(getActiveKeywordRemovalAmount(G, targetCard, 'damage+', '0')).toBe(1);

      // Try with snipeTargetIndex
      G.combatState.blockerIndex = null;
      G.combatState.snipeTargetIndex = 0;
      expect(getActiveKeywordRemovalAmount(G, targetCard, 'damage+', '0')).toBe(1);
    });
  });
});

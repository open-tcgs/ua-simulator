import { describe, it, expect } from 'vitest';
import {
  getPassiveAbilities,
  isTimingActive,
  evaluateCardPassives,
} from './evaluatePassiveEffects';
import { evaluateCrossCardEnergyReductions } from './evaluateCrossCardEnergyReductions';
import { createTestCard, createTestGameState } from '../../test/factories';

describe('evaluatePassiveEffects utility', () => {
  describe('getPassiveAbilities', () => {
    it('should return abilities with passive timings', () => {
      const card = createTestCard({
        abilities: [
          { id: '1', timing: 'duringYourTurn', actions: [] },
          { id: '2', timing: 'duringOpponentsTurn', actions: [] },
          { id: '3', timing: 'continuous', actions: [] },
          { id: '4', timing: 'onPlayed', passive: true, actions: [] }, // Legacy passive flag
          { id: '5', timing: 'onAttack', actions: [] }, // Not passive
        ],
      });
      const passives = getPassiveAbilities(card);
      expect(passives.map((p) => p.id)).toEqual(['1', '2', '3', '4']);
    });
  });

  describe('isTimingActive', () => {
    it('should return true for continuous and legacy passive', () => {
      expect(
        isTimingActive(
          createTestCard({ abilities: [{ id: '1', timing: 'continuous', actions: [] }] })
            .abilities[0],
          '0',
          '0',
        ),
      ).toBe(true);
      expect(
        isTimingActive(
          createTestCard({ abilities: [{ id: '1', timing: 'continuous', actions: [] }] })
            .abilities[0],
          '0',
          '1',
        ),
      ).toBe(true);
      expect(
        isTimingActive(
          createTestCard({
            abilities: [{ id: '1', timing: 'onPlayed', passive: true, actions: [] }],
          }).abilities[0],
          '0',
          '1',
        ),
      ).toBe(true);
    });

    it('should enforce duringYourTurn', () => {
      const card = createTestCard({
        abilities: [{ id: '1', timing: 'duringYourTurn', actions: [] }],
      });
      const ability = card.abilities[0];
      expect(isTimingActive(ability, '0', '0')).toBe(true);
      expect(isTimingActive(ability, '0', '1')).toBe(false);
    });

    it('should enforce duringOpponentsTurn', () => {
      const card = createTestCard({
        abilities: [{ id: '1', timing: 'duringOpponentsTurn', actions: [] }],
      });
      const ability = card.abilities[0];
      expect(isTimingActive(ability, '0', '0')).toBe(false);
      expect(isTimingActive(ability, '0', '1')).toBe(true);
    });
  });

  describe('evaluateCardPassives', () => {
    it('keeps a granted passive active while base suppression disables the printed passive', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'suppressed-passive-source',
        abilities: [
          {
            id: 'printed-bp',
            timing: 'continuous',
            actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
          },
        ],
        tempAbilities: [
          {
            id: 'granted-bp',
            timing: 'continuous',
            actions: [{ type: 'modifyBP', amount: 2000, target: 'self' }],
          },
        ],
        suppressionEffects: [{ duration: 'turn', scope: 'base' }],
      });

      expect(evaluateCardPassives(G, card, '0', '0').bpBonus).toBe(2000);
    });

    it('should aggregate BP and energy generation', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'test-card',
        abilities: [
          {
            id: 'bp-boost',
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
          },
          {
            id: 'energy-gen',
            timing: 'continuous',
            actions: [{ type: 'gainEnergyGeneration', amount: 1 }],
          },
        ],
      });

      const res = evaluateCardPassives(G, card, '0', '0');
      expect(res.bpBonus).toBe(1000);
      expect(res.energyGeneration).toBe(1);
    });

    it('should handle generateEnergyFromFrontLine action', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'test-card',
        abilities: [
          {
            id: 'fle',
            timing: 'continuous',
            actions: [{ type: 'generateEnergyFromFrontLine' }],
          },
        ],
      });

      const res = evaluateCardPassives(G, card, '0', '0');
      expect(res.generateEnergyFromFrontLine).toBe(true);
    });

    it('should respect conditions', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'test-card',
        abilities: [
          {
            id: 'bp-boost',
            timing: 'continuous',
            conditions: [{ type: 'sidelineCount', operator: '>=', value: 3 }],
            actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
          },
        ],
      });

      // Condition NOT met
      expect(evaluateCardPassives(G, card, '0', '0').bpBonus).toBe(0);

      // Condition met
      G.playerField.sidelined = [createTestCard(), createTestCard(), createTestCard()];
      expect(evaluateCardPassives(G, card, '0', '0').bpBonus).toBe(1000);
    });

    it('should respect suppressedTimings', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'test-card',
        abilities: [
          {
            id: 'bp-boost',
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', amount: 1000, target: 'self' }],
          },
        ],
        suppressedTimings: ['duringYourTurn'],
      });

      const res = evaluateCardPassives(G, card, '0', '0');
      expect(res.bpBonus).toBe(0);
    });
  });

  describe('evaluateCrossCardEnergyReductions', () => {
    it('should aggregate energy reduction from multiple sources', () => {
      const G = createTestGameState();
      const targetCard = createTestCard({ color: 'purple' });

      const source1 = createTestCard({
        gameCardId: 'source-1',
        abilities: [
          {
            id: 'reduce-1',
            timing: 'continuous',
            actions: [
              { type: 'reduceRequiredEnergy', amount: 1, restrictions: { color: ['purple'] } },
            ],
          },
        ],
      });
      const source2 = createTestCard({
        gameCardId: 'source-2',
        abilities: [
          {
            id: 'reduce-2',
            timing: 'duringYourTurn',
            actions: [{ type: 'reduceRequiredEnergy', amount: 1 }],
          },
        ],
      });

      G.playerField.frontLine = [source1];
      G.playerField.energyLine = [source2];

      // Player 1's turn
      expect(evaluateCrossCardEnergyReductions(G, targetCard, '0', '0').energyReduction).toBe(2);

      // Opponent's turn
      expect(evaluateCrossCardEnergyReductions(G, targetCard, '0', '1').energyReduction).toBe(1);
    });

    it('should respect suppressedTimings on source card', () => {
      const G = createTestGameState();
      const targetCard = createTestCard({ color: 'purple' });
      const source = createTestCard({
        gameCardId: 'source-1',
        abilities: [
          {
            id: 'reduce-1',
            timing: 'continuous',
            actions: [
              { type: 'reduceRequiredEnergy', amount: 1, restrictions: { color: ['purple'] } },
            ],
          },
        ],
        suppressedTimings: ['continuous'],
      });

      G.playerField.frontLine = [source];
      expect(evaluateCrossCardEnergyReductions(G, targetCard, '0', '0').energyReduction).toBe(0);
    });

    it('should handle self-reduction for cards NOT on field', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'self-reducer',
        abilities: [
          {
            id: 'auto-reduce',
            timing: 'continuous',
            actions: [{ type: 'reduceRequiredEnergy', amount: 1, target: 'self' }],
          },
        ],
      });

      // Card is in hand (not in scanned zones)
      expect(evaluateCrossCardEnergyReductions(G, card, '0', '0').energyReduction).toBe(0);
    });

    it('should NOT apply self-reduction to other cards in hand', () => {
      const G = createTestGameState();
      const targetCard = createTestCard({ gameCardId: 'target-card', name: 'Target-SampleFJ' });

      const sourceCard = createTestCard({
        gameCardId: 'source-card',
        name: 'Source-PilotOne',
        abilities: [
          {
            id: 'self-reduce',
            timing: 'duringYourTurn',
            passive: true,
            actions: [
              {
                type: 'reduceRequiredEnergy',
                amount: 2,
                target: 'self',
                restrictions: { zones: ['hand', 'sidelined'] },
              },
            ],
          },
        ],
      });

      // PilotOne is in the sidelined zone
      G.playerField.sidelined = [sourceCard];

      // Target card (SampleFJ) is in hand.
      // It should NOT get reduction from Source card's self-reduction.
      const res = evaluateCrossCardEnergyReductions(G, targetCard, '0', '0');
      expect(res.energyReduction).toBe(0);
    });

    it('should still apply global-reduction to other cards (Duelist scenario)', () => {
      const G = createTestGameState();
      const targetCard = createTestCard({
        gameCardId: 'target-card',
        name: 'Target-SampleFK',
        affinities: 'SampleFK',
        requiredEnergy: 6,
      });

      const sourceCard = createTestCard({
        gameCardId: 'source-card',
        name: 'Source-Duelist',
        abilities: [
          {
            id: 'global-reduce',
            timing: 'continuous',
            passive: true,
            actions: [
              {
                type: 'reduceRequiredEnergy',
                amount: 1,
                // target is unspecified (global)
                restrictions: { affinity: 'SampleFK', energyMin: 6 },
              },
            ],
          },
        ],
      });

      // Duelist is on the field (frontLine)
      G.playerField.frontLine = [sourceCard];

      // Target card is in hand and matches restrictions.
      // It SHOULD get reduction.
      const res = evaluateCrossCardEnergyReductions(G, targetCard, '0', '0');
      expect(res.energyReduction).toBe(1);
    });
  });
});

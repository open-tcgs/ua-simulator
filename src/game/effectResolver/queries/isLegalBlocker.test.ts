import { Card, CombatState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { matchesRestrictions } from './matchesRestrictions';
import { isLegalBlocker } from './isLegalBlocker';
import { createTestCard, createTestGameState } from '../../test/factories';

describe('isLegalBlocker', () => {
  const G = createTestGameState();
  const mockCard = (bp: number): Card =>
    createTestCard({
      gameCardId: 'test-card',
      name: 'Test Card',
      requiredEnergy: 0,
      apCost: 0,
      affinities: '',
      rarity: 'C',
      color: 'yellow',
      power: bp,
      damage: 1,
      energyGeneration: 0,
      restForDuration: 0,
      type: 'character',
      canMoveToFrontLine: true,
      keywords: {},
      tempKeywords: {},
      tempBP: 0,
      cardNumber: 'TEST-001',
    });

  it('should return true if no combatState is provided', () => {
    const card = mockCard(3000);
    expect(isLegalBlocker(G, card, '0', undefined)).toBe(true);
  });

  it('should return true if no restrictions are active', () => {
    const card = mockCard(3000);
    const combatState: CombatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      attackerId: null,
      snipeTargetIndex: null,
    };
    expect(isLegalBlocker(G, card, '0', combatState)).toBe(true);
  });

  it('should return false if the blocker has a static cannotBlock replacement effect', () => {
    const G_state = createTestGameState();
    const card = createTestCard({
      gameCardId: 'cannot-blocker',
      abilities: [
        {
          id: 'test-continuous-cannot-block',
          timing: 'continuous',
          description: 'This character cannot block.',
          conditions: [],
          actions: [{ type: 'replacementEffect', effectType: 'cannotBlock' }],
        },
      ],
    });
    const combatState: CombatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      attackerId: null,
      snipeTargetIndex: null,
    };

    expect(isLegalBlocker(G_state, card, '0', combatState)).toBe(false);
  });

  it('should return false for a chosen blocker that matches a temporary blocking restriction', () => {
    const G_state = createTestGameState();
    const card = createTestCard({
      gameCardId: 'chosen-blocker',
      power: 3000,
      tempBP: -1000,
    });
    G_state.fieldEffects.push({
      type: 'blockingRestriction',
      targetCardIds: ['chosen-blocker'],
      restrictions: { bpBelowBase: true },
      sourceCardId: 'source',
      playerId: '1',
      duration: 'turn',
    });
    const combatState: CombatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      attackerId: null,
      snipeTargetIndex: null,
    };

    expect(isLegalBlocker(G_state, card, '0', combatState)).toBe(false);
    expect(
      isLegalBlocker(
        G_state,
        createTestCard({ gameCardId: 'other-blocker', power: 3000, tempBP: -1000 }),
        '0',
        combatState,
      ),
    ).toBe(true);
    expect(
      isLegalBlocker(
        G_state,
        createTestCard({ gameCardId: 'chosen-blocker', power: 3000 }),
        '0',
        combatState,
      ),
    ).toBe(true);
  });

  it('blocks a scoped target only on that target controller opponent first attack', () => {
    const G_state = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', restForDuration: 1 });
    const blocker = createTestCard({ gameCardId: 'chosen-blocker', restForDuration: 0 });
    const otherBlocker = createTestCard({ gameCardId: 'other-blocker', restForDuration: 0 });
    G_state.playerField.frontLine = [attacker];
    G_state.playerTwoField.frontLine = [blocker, otherBlocker];
    G_state.turnHistory.attackCountByPlayer = { '0': 1 };
    G_state.fieldEffects.push({
      type: 'blockingRestriction',
      targetCardIds: ['chosen-blocker'],
      sourceCardId: 'source',
      playerId: '0',
      duration: 'turn',
      blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
    });
    const combatState: CombatState = {
      attackerIndex: 0,
      attackerId: '0',
      attackerZone: 'frontLine',
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
    };

    expect(isLegalBlocker(G_state, blocker, '1', combatState)).toBe(false);
    expect(isLegalBlocker(G_state, otherBlocker, '1', combatState)).toBe(true);
  });

  it('only rechecks numeric BP for a group restriction with no resolved target IDs', () => {
    const state = createTestGameState();
    const combat = state.combatState!;
    const blocker = createTestCard({ gameCardId: 'selected', power: 7000 });
    state.fieldEffects.push({
      type: 'blockingRestriction',
      targetCardIds: ['selected'],
      restrictions: { bpMin: 4000, bpMax: 5000 },
      sourceCardId: 'off-field-source',
      playerId: '0',
      duration: 'turn',
    });
    expect(isLegalBlocker(state, blocker, '1', combat)).toBe(false);
    state.fieldEffects[0] = {
      type: 'blockingRestriction',
      restrictions: { bpMin: 4000, bpMax: 5000 },
      sourceCardId: 'off-field-source',
      playerId: '0',
      duration: 'turn',
    };
    expect(isLegalBlocker(state, blocker, '1', combat)).toBe(true);
    expect(isLegalBlocker(state, createTestCard({ ...blocker, power: 5000 }), '1', combat)).toBe(false);
  });

  it('allows a scoped target after that target controller opponent first attack', () => {
    const G_state = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', restForDuration: 1 });
    const blocker = createTestCard({ gameCardId: 'chosen-blocker', restForDuration: 0 });
    G_state.playerField.frontLine = [attacker];
    G_state.playerTwoField.frontLine = [blocker];
    G_state.turnHistory.attackCountByPlayer = { '0': 2 };
    G_state.fieldEffects.push({
      type: 'blockingRestriction',
      targetCardIds: ['chosen-blocker'],
      sourceCardId: 'source',
      playerId: '0',
      duration: 'turn',
      blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
    });
    const combatState: CombatState = {
      attackerIndex: 0,
      attackerId: '0',
      attackerZone: 'frontLine',
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
    };

    expect(isLegalBlocker(G_state, blocker, '1', combatState)).toBe(true);
  });

  it('ignores malformed scoped blocking restrictions without target card ids', () => {
    const G_state = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', restForDuration: 1 });
    const blocker = createTestCard({ gameCardId: 'chosen-blocker', restForDuration: 0 });
    G_state.playerField.frontLine = [attacker];
    G_state.playerTwoField.frontLine = [blocker];
    G_state.turnHistory.attackCountByPlayer = { '0': 1 };
    G_state.fieldEffects.push({
      type: 'blockingRestriction',
      sourceCardId: 'source',
      playerId: '0',
      duration: 'turn',
      blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
    });
    const combatState: CombatState = {
      attackerIndex: 0,
      attackerId: '0',
      attackerZone: 'frontLine',
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
    };

    expect(isLegalBlocker(G_state, blocker, '1', combatState)).toBe(true);
  });

  it('derives the restricted card controller from the field when playerId is stale', () => {
    const G_state = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', restForDuration: 1 });
    const blocker = createTestCard({ gameCardId: 'chosen-blocker', restForDuration: 0 });
    G_state.playerField.frontLine = [attacker];
    G_state.playerTwoField.frontLine = [blocker];
    G_state.turnHistory.attackCountByPlayer = { '0': 1 };
    G_state.fieldEffects.push({
      type: 'blockingRestriction',
      targetCardIds: ['chosen-blocker'],
      sourceCardId: 'source',
      playerId: '0',
      duration: 'turn',
      blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
    });
    const combatState: CombatState = {
      attackerIndex: 0,
      attackerId: '0',
      attackerZone: 'frontLine',
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
    };

    expect(isLegalBlocker(G_state, blocker, '0', combatState)).toBe(false);
  });

  it('should return false if BP is less than or equal to cantBeBlockedBpLessEqual', () => {
    const card = mockCard(3000);
    const combatState: CombatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      cantBeBlockedBpLessEqual: 3000,
      attackerId: null,
      snipeTargetIndex: null,
    };
    expect(isLegalBlocker(G, card, '0', combatState)).toBe(false);

    const card2 = mockCard(2500);
    expect(isLegalBlocker(G, card2, '0', combatState)).toBe(false);
  });

  it('should return true if BP is greater than cantBeBlockedBpLessEqual', () => {
    const card = mockCard(3500);
    const combatState: CombatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      cantBeBlockedBpLessEqual: 3000,
      attackerId: null,
      snipeTargetIndex: null,
    };
    expect(isLegalBlocker(G, card, '0', combatState)).toBe(true);
  });

  it('should return false if BP is greater than or equal to cantBeBlockedBpGreaterEqual', () => {
    const card = mockCard(4000);
    const combatState: CombatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      cantBeBlockedBpGreaterEqual: 4000,
      attackerId: null,
      snipeTargetIndex: null,
    };
    expect(isLegalBlocker(G, card, '0', combatState)).toBe(false);

    const card2 = mockCard(4500);
    expect(isLegalBlocker(G, card2, '0', combatState)).toBe(false);
  });

  it('should return true if BP is less than cantBeBlockedBpGreaterEqual', () => {
    const card = mockCard(3500);
    const combatState: CombatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      cantBeBlockedBpGreaterEqual: 4000,
      attackerId: null,
      snipeTargetIndex: null,
    };
    expect(isLegalBlocker(G, card, '0', combatState)).toBe(true);
  });

  it('should handle combined restrictions', () => {
    const combatState: CombatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      cantBeBlockedBpLessEqual: 2000,
      cantBeBlockedBpGreaterEqual: 5000,
      attackerId: null,
      snipeTargetIndex: null,
    };

    expect(isLegalBlocker(G, mockCard(1500), '0', combatState)).toBe(false); // <= 2000
    expect(isLegalBlocker(G, mockCard(2000), '0', combatState)).toBe(false); // <= 2000
    expect(isLegalBlocker(G, mockCard(3000), '0', combatState)).toBe(true); // Between 2000 and 5000
    expect(isLegalBlocker(G, mockCard(5000), '0', combatState)).toBe(false); // >= 5000
    expect(isLegalBlocker(G, mockCard(6000), '0', combatState)).toBe(false); // >= 5000
  });

  it('uses the blocker controller’s field aura for opposing targets and block limits', () => {
    const state = createTestGameState();
    const blocker = createTestCard({ gameCardId: 'blocker', name: 'Guard', requiredEnergy: 4 });
    const aura = createTestCard({
      gameCardId: 'provider',
      abilities: [
        {
          id: 'discount',
          timing: 'continuous',
          actions: [
            {
              type: 'reduceRequiredEnergy',
              target: 'all',
              amount: 1,
              restrictions: { name: 'Guard' },
            },
            {
              type: 'reduceRequiredEnergy',
              target: 'all',
              amount: 1,
              appliesTo: ['play'],
              restrictions: { name: 'Guard' },
            },
          ],
        },
      ],
    });
    const combat: CombatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      cantBeBlockedEnergyGreaterEqual: 4,
      attackerId: null,
      snipeTargetIndex: null,
    };
    state.playerTwoField.frontLine = [blocker, aura];
    const matches = () =>
      matchesRestrictions(blocker, { energyMin: 3, energyMax: 3 }, { G: state, playerId: '0' });
    expect(matches()).toBe(true);
    const opponent = { G: state, playerId: '0' };
    expect(matchesRestrictions(blocker, { effectiveRequiredEnergyMax: 3 }, opponent)).toBe(true);
    expect(
      matchesRestrictions(blocker, { energyMax: 3, effectiveRequiredEnergyMin: 4 }, opponent),
    ).toBe(false);
    expect(
      matchesRestrictions(blocker, { effectiveRequiredEnergyMin: 3 }, { G: state, playerId: '1' }),
    ).toBe(true);
    expect(
      matchesRestrictions(
        blocker,
        {
          effectiveRequiredEnergyMaxDynamic: {
            source: 'fieldCount',
            baseValue: 2,
            perCount: 1,
            restrictions: { targetField: 'self', zones: ['frontLine'] },
          },
        },
        opponent,
      ),
    ).toBe(false);
    expect(isLegalBlocker(state, blocker, '1', combat)).toBe(true);
    state.playerTwoField.frontLine = [blocker];
    state.playerField.frontLine = [aura];
    expect(matches()).toBe(false);
    expect(isLegalBlocker(state, blocker, '1', combat)).toBe(false);
  });

  it('ignores a targetless Raid-base discount when checking the blocker', () => {
    const state = createTestGameState();
    const blocker = createTestCard({
      gameCardId: 'base',
      requiredEnergy: 4,
      abilities: [
        {
          id: 'raid-discount',
          timing: 'continuous',
          actions: [{ type: 'reduceRequiredEnergy', amount: 1, raidBase: 'self' }],
        },
      ],
    });
    state.playerTwoField.frontLine = [blocker];
    const combat: CombatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      cantBeBlockedEnergyGreaterEqual: 4,
      attackerId: null,
      snipeTargetIndex: null,
    };
    expect(isLegalBlocker(state, blocker, '1', combat)).toBe(false);
  });

  it('should return false if required energy is greater than or equal to cantBeBlockedEnergyGreaterEqual', () => {
    const combatState: CombatState = {
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      cantBeBlockedEnergyGreaterEqual: 4,
      attackerId: null,
      snipeTargetIndex: null,
    };

    expect(
      isLegalBlocker(G, createTestCard({ requiredEnergy: 4, power: 2000 }), '0', combatState),
    ).toBe(false);
    expect(
      isLegalBlocker(G, createTestCard({ requiredEnergy: 5, power: 2000 }), '0', combatState),
    ).toBe(false);
    expect(
      isLegalBlocker(G, createTestCard({ requiredEnergy: 3, power: 2000 }), '0', combatState),
    ).toBe(true);
    const alternate = { requiredEnergy: 5, color: 'blue' as const };
    const allZones = createTestCard({
      requiredEnergy: 0,
      alternateRequiredEnergy: [{ ...alternate, zones: 'all' }],
    });
    const deckOnly = createTestCard({
      requiredEnergy: 0,
      alternateRequiredEnergy: [{ ...alternate, zones: ['deck'] }],
    });
    expect(isLegalBlocker(G, allZones, '0', combatState)).toBe(false);
    expect(isLegalBlocker(G, deckOnly, '0', combatState)).toBe(true);
  });

  describe('Feature 15: combatRestrictions', () => {
    it('uses the attacker’s live ability conditions at each block decision', () => {
      const state = createTestGameState();
      const attacker = createTestCard({
        gameCardId: 'attacker',
        abilities: [
          {
            id: 'conditional-unblockable',
            timing: 'continuous',
            conditions: [
              { type: 'cardExists', restrictions: { name: 'support', zones: ['energyLine'] } },
            ],
            actions: [],
            combatRestrictions: [{ unblockableBy: { bpMax: 3000 } }],
          },
        ],
      });
      state.playerField.frontLine = [attacker];
      const combat: CombatState = {
        attackerIndex: 0,
        attackerId: '0',
        attackerZone: 'frontLine',
        blockerIndex: null,
        targetedLife: [],
        lifeToTarget: 1,
        targetedPlayer: '1',
        snipeTargetIndex: null,
      };
      const blocker = mockCard(3000);
      expect(isLegalBlocker(state, blocker, '1', combat)).toBe(true);
      state.playerField.energyLine = [createTestCard({ name: 'support' })];
      expect(isLegalBlocker(state, blocker, '1', combat)).toBe(false);
      state.playerField.energyLine = [];
      expect(isLegalBlocker(state, blocker, '1', combat)).toBe(true);
    });

    it('should block if blocker matches attacker combatRestrictions', () => {
      const attacker = createTestCard({
        gameCardId: 'attacker',
        combatRestrictions: [{ unblockableBy: { bpMax: 3000 } }],
      });
      const G_state = createTestGameState();
      G_state.playerField.frontLine[0] = attacker;

      const combatState: CombatState = {
        attackerIndex: 0,
        attackerId: '0',
        attackerZone: 'frontLine',
        blockerIndex: null,
        targetedLife: [],
        lifeToTarget: 1,
        targetedPlayer: '1',
        snipeTargetIndex: null,
      };

      const blocker = mockCard(3000);
      expect(isLegalBlocker(G_state, blocker, '1', combatState)).toBe(false);
    });

    it('should NOT block if blocker does NOT match attacker combatRestrictions', () => {
      const attacker = createTestCard({
        gameCardId: 'attacker',
        combatRestrictions: [{ unblockableBy: { bpMax: 3000 } }],
      });
      const G_state = createTestGameState();
      G_state.playerField.frontLine[0] = attacker;

      const combatState: CombatState = {
        attackerIndex: 0,
        attackerId: '0',
        attackerZone: 'frontLine',
        blockerIndex: null,
        targetedLife: [],
        lifeToTarget: 1,
        targetedPlayer: '1',
        snipeTargetIndex: null,
      };

      const blocker = mockCard(3500);
      expect(isLegalBlocker(G_state, blocker, '1', combatState)).toBe(true);
    });

    it('should work symmetrically for Player 2', () => {
      const attacker = createTestCard({
        gameCardId: 'attacker',
        combatRestrictions: [{ unblockableBy: { bpMax: 3000 } }],
      });
      const G_state = createTestGameState();
      G_state.playerTwoField.frontLine[0] = attacker;

      const combatState: CombatState = {
        attackerIndex: 0,
        attackerId: '1',
        attackerZone: 'frontLine',
        blockerIndex: null,
        targetedLife: [],
        lifeToTarget: 1,
        targetedPlayer: '0',
        snipeTargetIndex: null,
      };

      const blocker = mockCard(3000);
      expect(isLegalBlocker(G_state, blocker, '0', combatState)).toBe(false);
    });
  });
});

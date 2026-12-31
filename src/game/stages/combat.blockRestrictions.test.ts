import { describe, it, expect } from 'vitest';
import { blockStage } from './combat';
import { createTestCard } from '../test/factories';
import {
  createTestCtx,
  createTestEvents,
  createTestCombatState,
  TestMoveFn,
  createTestGameState,
} from '../test/factories';

function setupCombatTest() {
  const G = createTestGameState();
  const ctx = createTestCtx({
    currentPlayer: '0',
    playOrder: ['0', '1'],
    activePlayers: { '1': 'block' },
  });

  const events = createTestEvents();

  return { G, ctx, events };
}

describe('Combat Block Restrictions', () => {
  it('rejects Skip when an attack ability grants forceBlock after declaration', () => {
    const { G, ctx, events } = setupCombatTest();
    const attacker = createTestCard({ gameCardId: 'attacker' });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [createTestCard({ restForDuration: 0 })];
    G.combatState = createTestCombatState({ forceBlockActive: false });
    attacker.tempKeywords.forceBlock = { name: 'forceBlock', value: 1 };
    expect((blockStage.moves!.skipBlock as TestMoveFn)({ G, ctx, events, playerID: '1' })).toBe(
      'INVALID_MOVE',
    );
  });

  it('should force a block if Force Block is active and defender has units', () => {
    const { G, ctx, events } = setupCombatTest();

    // Setup: Attacker has Force Block
    const attacker = {
      ...createTestCard(),
      keywords: { forceBlock: { name: 'forceBlock' as const, value: 1 } },
      restForDuration: 0,
    };
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [{ ...createTestCard(), restForDuration: 0 }];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      forceBlockActive: true,
      attackerId: '0',
    });

    // Move: skipBlock should be invalid
    const result = (blockStage.moves!.skipBlock as TestMoveFn)({ G, ctx, events, playerID: '1' });
    expect(result).toBe('INVALID_MOVE');
  });

  it('should allow skipBlock if Force Block is active but defender has NO units', () => {
    const { G, ctx, events } = setupCombatTest();

    // Setup: Attacker has Force Block
    G.playerField.frontLine = [
      createTestCard({
        ...createTestCard(),
        keywords: { forceBlock: { name: 'forceBlock' as const, value: 1 } },
        restForDuration: 0,
      }),
    ];
    G.playerTwoField.frontLine = []; // No units
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      forceBlockActive: true,
      attackerId: '0',
    });

    // Move: skipBlock should be valid
    const result = (blockStage.moves!.skipBlock as TestMoveFn)({ G, ctx, events, playerID: '1' });
    expect(result).not.toBe('INVALID_MOVE');
    expect(G.combatState.attackerIndex).toBe(null); // Combat state reset
  });

  it('should prevent blocking if card BP is <= cantBeBlockedBpLessEqual', () => {
    const { G, ctx, events } = setupCombatTest();

    // Setup: Attacker restricted (can't be blocked by BP <= 3000)
    G.playerField.frontLine = [
      createTestCard({
        ...createTestCard(),
        keywords: { cantBeBlockedBpMax: { name: 'cantBeBlockedBpMax' as const, value: 3000 } },
        restForDuration: 0,
      }),
    ];
    const weakBlocker = { ...createTestCard(), power: 3000, restForDuration: 0 };
    G.playerTwoField.frontLine = [weakBlocker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      cantBeBlockedBpLessEqual: 3000,
      attackerId: '0',
    });

    // Move: declareBlock with weak blocker should be invalid
    const result = (blockStage.moves!.declareBlock as TestMoveFn)(
      { G, ctx, events, playerID: '1' },
      0,
    );
    expect(result).toBe('INVALID_MOVE');
  });

  it('should allow blocking if card BP is > cantBeBlockedBpLessEqual', () => {
    const { G, ctx, events } = setupCombatTest();

    G.playerField.frontLine = [
      createTestCard({
        ...createTestCard(),
        power: 5000,
        keywords: { cantBeBlockedBpMax: { name: 'cantBeBlockedBpMax' as const, value: 3000 } },
        restForDuration: 0,
      }),
    ];
    const strongBlocker = { ...createTestCard(), power: 3500, restForDuration: 0 };
    G.playerTwoField.frontLine = [strongBlocker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      cantBeBlockedBpLessEqual: 3000,
      attackerId: '0',
    });

    // Move: declareBlock with strong blocker should be valid
    const result = (blockStage.moves!.declareBlock as TestMoveFn)(
      { G, ctx, events, playerID: '1' },
      0,
    );
    expect(result).not.toBe('INVALID_MOVE');
    expect(G.playerTwoField.sidelined.length).toBe(1); // Attacker (5000) >= Blocker (3500)
  });

  it('should handle combined Force Block and BP restrictions', () => {
    const { G, ctx, events } = setupCombatTest();

    // Setup: Force Block AND check BP
    G.playerField.frontLine = [
      createTestCard({
        ...createTestCard(),
        keywords: {
          forceBlock: { name: 'forceBlock' as const, value: 1 },
          cantBeBlockedBpMax: { name: 'cantBeBlockedBpMax' as const, value: 3000 },
        },
        restForDuration: 0,
      }),
    ];
    const weakBlocker = { ...createTestCard(), power: 3000, restForDuration: 0 };
    const strongBlocker = { ...createTestCard(), power: 5000, restForDuration: 0 };
    G.playerTwoField.frontLine = [weakBlocker, strongBlocker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      forceBlockActive: true,
      cantBeBlockedBpLessEqual: 3000,
      attackerId: '0',
    });

    // 1. Skip Block should be invalid (Force Block active + has units)
    expect((blockStage.moves!.skipBlock as TestMoveFn)({ G, ctx, events, playerID: '1' })).toBe(
      'INVALID_MOVE',
    );

    // 2. Declare Block with weak blocker should be invalid (BP restriction)
    expect(
      (blockStage.moves!.declareBlock as TestMoveFn)({ G, ctx, events, playerID: '1' }, 0),
    ).toBe('INVALID_MOVE');

    // 3. Declare Block with strong blocker should be valid
    const result = (blockStage.moves!.declareBlock as TestMoveFn)(
      { G, ctx, events, playerID: '1' },
      1,
    );
    expect(result).not.toBe('INVALID_MOVE');
  });

  it('should allow skipBlock if Force Block is active but all defenders are illegal blockers', () => {
    const { G, ctx, events } = setupCombatTest();

    // Setup: Force Block active, but only weak blocker available and attacker has BP restriction
    G.playerField.frontLine = [
      createTestCard({
        ...createTestCard(),
        keywords: {
          forceBlock: { name: 'forceBlock' as const, value: 1 },
          cantBeBlockedBpMax: { name: 'cantBeBlockedBpMax' as const, value: 5000 },
        },
        restForDuration: 0,
      }),
    ];
    const weakBlocker = { ...createTestCard(), power: 3000, restForDuration: 0 };
    G.playerTwoField.frontLine = [weakBlocker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      forceBlockActive: true,
      cantBeBlockedBpLessEqual: 5000,
      attackerId: '0',
    });

    expect((blockStage.moves!.skipBlock as TestMoveFn)({ G, ctx, events, playerID: '1' })).not.toBe(
      'INVALID_MOVE',
    );
  });

  it('should prevent skipBlock when a targeted must-block pair can be satisfied', () => {
    const { G, ctx, events } = setupCombatTest();

    G.playerField.frontLine = [{ ...createTestCard(), gameCardId: 'fixtureBF', restForDuration: 0 }];
    G.playerTwoField.frontLine = [
      { ...createTestCard(), gameCardId: 'forced-blocker', restForDuration: 0 },
    ];
    G.fieldEffects.push({
      type: 'forceBlockPair',
      blockerCardId: 'forced-blocker',
      attackerCardId: 'fixtureBF',
      sourceCardId: 'blockRestrictionActor',
      playerId: '0',
      duration: 'turn',
    });
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      attackerId: '0',
    });

    expect((blockStage.moves!.skipBlock as TestMoveFn)({ G, ctx, events, playerID: '1' })).toBe(
      'INVALID_MOVE',
    );
  });

  it('should reject a different blocker while the targeted must-block blocker is able', () => {
    const { G, ctx, events } = setupCombatTest();

    G.playerField.frontLine = [{ ...createTestCard(), gameCardId: 'fixtureBF', restForDuration: 0 }];
    G.playerTwoField.frontLine = [
      { ...createTestCard(), gameCardId: 'other-blocker', restForDuration: 0 },
      { ...createTestCard(), gameCardId: 'forced-blocker', restForDuration: 0 },
    ];
    G.fieldEffects.push({
      type: 'forceBlockPair',
      blockerCardId: 'forced-blocker',
      attackerCardId: 'fixtureBF',
      sourceCardId: 'blockRestrictionActor',
      playerId: '0',
      duration: 'turn',
    });
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      attackerId: '0',
    });

    expect(
      (blockStage.moves!.declareBlock as TestMoveFn)({ G, ctx, events, playerID: '1' }, 0),
    ).toBe('INVALID_MOVE');
    expect(
      (blockStage.moves!.declareBlock as TestMoveFn)({ G, ctx, events, playerID: '1' }, 1),
    ).not.toBe('INVALID_MOVE');
  });

  it('should allow skipBlock when the targeted must-block blocker is unable to block', () => {
    const { G, ctx, events } = setupCombatTest();

    G.playerField.frontLine = [{ ...createTestCard(), gameCardId: 'fixtureBF', restForDuration: 0 }];
    G.playerTwoField.frontLine = [
      { ...createTestCard(), gameCardId: 'forced-blocker', restForDuration: 1 },
    ];
    G.fieldEffects.push({
      type: 'forceBlockPair',
      blockerCardId: 'forced-blocker',
      attackerCardId: 'fixtureBF',
      sourceCardId: 'blockRestrictionActor',
      playerId: '0',
      duration: 'turn',
    });
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      attackerId: '0',
    });

    expect((blockStage.moves!.skipBlock as TestMoveFn)({ G, ctx, events, playerID: '1' })).not.toBe(
      'INVALID_MOVE',
    );
  });

  it('should prevent skipBlock while a mustBlockIfAble blocker can block', () => {
    const { G, ctx, events } = setupCombatTest();

    G.playerField.frontLine = [{ ...createTestCard(), gameCardId: 'attacker', restForDuration: 0 }];
    G.playerTwoField.frontLine = [
      createTestCard({
        ...createTestCard(),
        gameCardId: 'blockRequirementUnit',
        restForDuration: 0,
        keywords: { mustBlockIfAble: { name: 'mustBlockIfAble' as const, value: 1 } },
      }),
    ];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      attackerZone: 'frontLine',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
    });

    expect((blockStage.moves!.skipBlock as TestMoveFn)({ G, ctx, events, playerID: '1' })).toBe(
      'INVALID_MOVE',
    );
  });

  it('should reject a different blocker while a mustBlockIfAble blocker can block', () => {
    const { G, ctx, events } = setupCombatTest();

    G.playerField.frontLine = [{ ...createTestCard(), gameCardId: 'attacker', restForDuration: 0 }];
    G.playerTwoField.frontLine = [
      { ...createTestCard(), gameCardId: 'other-blocker', restForDuration: 0 },
      {
        ...createTestCard(),
        gameCardId: 'blockRequirementUnit',
        restForDuration: 0,
        keywords: { mustBlockIfAble: { name: 'mustBlockIfAble' as const, value: 1 } },
      },
    ];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      attackerZone: 'frontLine',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
    });

    expect(
      (blockStage.moves!.declareBlock as TestMoveFn)({ G, ctx, events, playerID: '1' }, 0),
    ).toBe('INVALID_MOVE');
    expect(
      (blockStage.moves!.declareBlock as TestMoveFn)({ G, ctx, events, playerID: '1' }, 1),
    ).not.toBe('INVALID_MOVE');
  });

  it('should allow skipBlock when a mustBlockIfAble blocker is unable to block', () => {
    const { G, ctx, events } = setupCombatTest();

    G.playerField.frontLine = [{ ...createTestCard(), gameCardId: 'attacker', restForDuration: 0 }];
    G.playerTwoField.frontLine = [
      createTestCard({
        ...createTestCard(),
        gameCardId: 'blockRequirementUnit',
        restForDuration: 1,
        keywords: { mustBlockIfAble: { name: 'mustBlockIfAble' as const, value: 1 } },
      }),
    ];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      attackerZone: 'frontLine',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
    });

    expect((blockStage.moves!.skipBlock as TestMoveFn)({ G, ctx, events, playerID: '1' })).not.toBe(
      'INVALID_MOVE',
    );
  });

  it('rejects a selected first-attack-restricted blocker but allows another blocker', () => {
    const { G, ctx, events } = setupCombatTest();

    G.playerField.frontLine = [{ ...createTestCard(), gameCardId: 'attacker', restForDuration: 1 }];
    G.playerTwoField.frontLine = [
      { ...createTestCard(), gameCardId: 'restricted-blocker', restForDuration: 0 },
      { ...createTestCard(), gameCardId: 'other-blocker', restForDuration: 0 },
    ];
    G.turnHistory.attackCountByPlayer = { '0': 1 };
    G.fieldEffects.push({
      type: 'blockingRestriction',
      targetCardIds: ['restricted-blocker'],
      sourceCardId: 'sample-block-restriction',
      playerId: '0',
      duration: 'turn',
      blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
    });
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      attackerZone: 'frontLine',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
    });

    expect(
      (blockStage.moves!.declareBlock as TestMoveFn)({ G, ctx, events, playerID: '1' }, 0),
    ).toBe('INVALID_MOVE');
    expect(
      (blockStage.moves!.declareBlock as TestMoveFn)({ G, ctx, events, playerID: '1' }, 1),
    ).not.toBe('INVALID_MOVE');
  });

  it('allows skipBlock when mustBlockIfAble is first-attack-restricted and no other blocker is required', () => {
    const { G, ctx, events } = setupCombatTest();

    G.playerField.frontLine = [{ ...createTestCard(), gameCardId: 'attacker', restForDuration: 1 }];
    G.playerTwoField.frontLine = [
      createTestCard({
        ...createTestCard(),
        gameCardId: 'blockRequirementUnit',
        restForDuration: 0,
        keywords: { mustBlockIfAble: { name: 'mustBlockIfAble' as const, value: 1 } },
      }),
    ];
    G.turnHistory.attackCountByPlayer = { '0': 1 };
    G.fieldEffects.push({
      type: 'blockingRestriction',
      targetCardIds: ['blockRequirementUnit'],
      sourceCardId: 'sample-block-restriction',
      playerId: '0',
      duration: 'turn',
      blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
    });
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      attackerZone: 'frontLine',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
    });

    expect((blockStage.moves!.skipBlock as TestMoveFn)({ G, ctx, events, playerID: '1' })).not.toBe(
      'INVALID_MOVE',
    );
  });
});

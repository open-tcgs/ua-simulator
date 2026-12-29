import { describe, it, expect } from 'vitest';
import { moves } from '../moves/main';

import { GameState } from '../../types';
import { INVALID_MOVE } from 'boardgame.io/core';
import { createTestGameState, createTestCard } from '../test/factories';

describe('activateMainAbility', () => {
  const playerId = '0';
  const getMockState = (): GameState =>
    createTestGameState({
      stage: 'main',
      turnHistory: {
        usedAbilities: [],
        usedNamedAbilities: [],
        processedEventCount: 0,
        canMoveCards: true,
        canApDraw: true,
        sidelinedThisTurn: false,
        cardsSidelinedByAbility: [],
        opponentSidelinedThisTurn: false,
        attackCount: {},
        blockCount: {},
        events: [],
      },
      playerField: {
        hand: [],
        frontLine: [],
        energyLine: [],
        deck: [],
        life: [],
        removal: [],
        sidelined: [],
        apLine: [],
        apAvailable: 0,
        energyAvailable: 0,
      },
      playerTwoField: {
        hand: [],
        frontLine: [],
        energyLine: [],
        deck: [],
        life: [],
        removal: [],
        sidelined: [],
        apLine: [],
        apAvailable: 0,
        energyAvailable: 0,
      },
      setupComplete: true,
      targetUnit: false,
      activeResolution: undefined,
      combatState: {
        attackerIndex: null,
        blockerIndex: null,
        targetedLife: [],
        lifeToTarget: 0,
        targetedPlayer: '',
        attackerId: null,
        snipeTargetIndex: null,
      },

      pendingAbilities: [],
      fieldEffects: [],
      phase: 'play',
      turn: 1,
      pendingRaidCardId: '',
      playerId: playerId,
      playerTwoId: '1',
    });

  it('should return INVALID_MOVE if the activateMain ability explicitly requires isRaided', () => {
    const G = getMockState();
    const cardId = 'raid-card-unraided';
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: cardId,
        isRaided: false, // The card is not raided
        raidTargets: ['Pilot One'], // It has raid targets
        abilities: [
          {
            id: 'activate-test',
            timing: 'activateMain',
            description: 'Test Ability',
            conditions: [{ type: 'isRaided' }],
            actions: [],
          },
        ],
      }),
    ];

    const result = moves.activateMainAbility(G, playerId, cardId);

    expect(result).toBe(INVALID_MOVE);
  });

  it('should trigger ability if the card is a raid card AND is raided', () => {
    const G = getMockState();
    const cardId = 'raid-card-raided';
    G.playerField.frontLine = [
      createTestCard({
        ...createTestCard(),
        gameCardId: cardId,
        isRaided: true,
        raidTargets: ['Pilot One'],
        abilities: [
          {
            id: 'activate-test',
            timing: 'activateMain',
            description: 'Test Ability',
            actions: [{ type: 'sideline', target: 'choice' }], // target: 'choice' forces interactivity
          },
        ],
      }),
    ];

    const result = moves.activateMainAbility(G, playerId, cardId) as {
      pendingInteractive?: boolean;
    };

    expect(result).not.toBe(INVALID_MOVE);
    expect(result.pendingInteractive).toBeDefined();
    expect(G.pendingAbilities.length).toBe(1);
    expect(G.pendingAbilities[0].ability.id).toBe('activate-test');
  });

  it('should trigger ability if the card has no raid targets (non-raid character or site)', () => {
    const G = getMockState();
    const cardId = 'regular-card';
    G.playerField.frontLine = [
      createTestCard({
        ...createTestCard(),
        gameCardId: cardId,
        isRaided: false, // Sites and normal characters aren't raided
        raidTargets: [], // No raid targets
        abilities: [
          {
            id: 'activate-test-regular',
            timing: 'activateMain',
            description: 'Test Ability',
            actions: [{ type: 'sideline', target: 'choice' }], // target: 'choice' forces interactivity
          },
        ],
      }),
    ];

    const result = moves.activateMainAbility(G, playerId, cardId) as {
      pendingInteractive?: boolean;
    };

    expect(result).not.toBe(INVALID_MOVE);
    expect(result.pendingInteractive).toBeDefined();
    // Note: The move itself returns { pendingInteractive: true } and relies on the wrapper layer to handle the event.
    // The triggerAbilities atom adds to G.pendingAbilities.
    expect(G.pendingAbilities.length).toBe(1);
    expect(G.pendingAbilities[0].ability.id).toBe('activate-test-regular');
  });

  it('should return INVALID_MOVE if ability is oncePerTurn and already used', () => {
    const G = getMockState();
    const cardId = 'regular-card';
    const optAbilityId = 'opt-test-regular';

    G.turnHistory.usedAbilities = [optAbilityId]; // Mark as used

    G.playerField.frontLine = [
      createTestCard({
        ...createTestCard(),
        gameCardId: cardId,
        isRaided: false,
        raidTargets: [],
        abilities: [
          {
            id: optAbilityId,
            timing: 'activateMain',
            oncePerTurn: true, // Key property
            description: 'Test Ability',
            actions: [],
          },
        ],
      }),
    ];

    const result = moves.activateMainAbility(G, playerId, cardId);

    expect(result).toBe(INVALID_MOVE);
  });
});

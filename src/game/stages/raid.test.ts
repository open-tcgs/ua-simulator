import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import { describe, expect, it } from 'vitest';

import { createTestCard, createTestCtx, createTestGameState } from '../test/factories';

import { Card, CardColor, getActiveResolutionDecisionToken } from '@core-types';
import { moves as raidMoves } from '../moves/raid';
import { resolvePendingAbilityQueue, selectAbilityChoice } from '../effectResolver';
import { createOnTriggerRaidAbility } from '../abilities';

function createRaidCard(cardColor: CardColor = 'yellow') {
  const card = createTestCard({
    name: 'Raid Link Bot',
    color: cardColor,
    requiredEnergy: 0,
    apCost: 1,
    power: 5000,
    damage: 3,
    cardNumber: '008',
    raidTargets: ['UAT-01-001'],
  });
  card.abilities = [createOnTriggerRaidAbility(card.gameCardId)];
  return card;
}

function setupRaidTest() {
  const gameState = createTestGameState();

  return {
    gameState: {
      ...gameState,
      playerField: {
        ...gameState.playerField,
        frontLine: [createTestCard({ name: 'UAT-01-001', color: 'yellow' })],
        hand: [createRaidCard('yellow')],
        energyAvailable: 1, // Add energy for raid requirements
        apAvailable: 1, // Add AP for raid requirements
      },
      playerTwoField: {
        ...gameState.playerTwoField,
        frontLine: [createTestCard({ color: 'blue' })],
      },
    },
    ctx: createTestCtx({
      currentPlayer: '0',
      playOrder: ['0', '1'],
    }),
  };
}

describe('Raid Stage', () => {
  it('should allow a player to raid a character in front line', () => {
    const { gameState } = setupRaidTest();
    const cardToPlay = gameState.playerField.hand[0];
    const targetCard = gameState.playerField.frontLine[0];

    // Add explicit Raid activation ability
    cardToPlay.abilities.push({
      id: 'raid-activation',
      timing: 'onPlayed',
      description: 'Raid: Switch to active.',
      conditions: [{ type: 'isRaided' }],
      actions: [{ type: 'switchState', target: 'self', state: 'active' }],
    });

    raidMoves.raidCard(gameState, '0', {
      handCardId: cardToPlay.gameCardId,
      targetCardId: targetCard.gameCardId,
      targetZone: 'frontLine',
    });

    expect(gameState.playerField.hand.length).toBe(0);
    expect(gameState.playerField.frontLine[0].gameCardId).toBe(cardToPlay.gameCardId);
    expect(gameState.playerField.frontLine[0].isRaided).toBe(true);

    // In our new flow, raidCard move (which calls executeRaid) already triggers onPlayed.
    // So BP gain or other effects should happen automatically.
    expect(gameState.playerField.frontLine[0].restForDuration).toBe(0);
  });

  it('should allow a player to raid a character in energy line', () => {
    const { gameState } = setupRaidTest();
    const cardToPlay = gameState.playerField.hand[0];
    const targetCard = gameState.playerField.frontLine[0];
    gameState.playerField.energyLine = [targetCard];
    gameState.playerField.frontLine = [];
    raidMoves.raidCard(gameState, '0', {
      handCardId: cardToPlay.gameCardId,
      targetCardId: targetCard.gameCardId,
      targetZone: 'energyLine',
    });

    expect(gameState.playerField.hand.length).toBe(0);
    expect(gameState.playerField.energyLine[0].gameCardId).toBe(cardToPlay.gameCardId);
    expect(gameState.playerField.energyLine[0].isRaided).toBe(true);
  });

  it('should allow to play to energy line and move to front line via explicit ability', () => {
    const { gameState } = setupRaidTest();
    const cardToPlay = gameState.playerField.hand[0];
    const targetCard = gameState.playerField.frontLine[0];

    // Add explicit Raid activation + movement ability
    cardToPlay.abilities.push({
      id: 'raid-activation',
      timing: 'onPlayed',
      description: 'Raid: Switch to active. May move to the front line.',
      conditions: [{ type: 'isRaided' }],
      actions: [{ type: 'switchState', target: 'self', state: 'active' }],
      choices: [
        {
          id: 'move-to-front',
          description: 'Move to the front line.',
          conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
          actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'frontLine' }],
        },
        {
          id: 'stay-in-energy',
          description: 'Stay in the energy line.',
          conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
          actions: [],
        },
      ],
    });

    gameState.playerField.energyLine = [targetCard];
    gameState.playerField.frontLine = [];
    const result = raidMoves.raidCard(gameState, '0', {
      handCardId: cardToPlay.gameCardId,
      targetCardId: targetCard.gameCardId,
      targetZone: 'energyLine',
    });

    expect(gameState.playerField.hand.length).toBe(0);
    expect(gameState.playerField.energyLine[0].gameCardId).toBe(cardToPlay.gameCardId);

    // Verify it returned WAITING_FOR_INPUT for the choice
    expect(result).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' }),
    );

    // Select the choice to move to front line
    const choiceResult = selectAbilityChoice(
      gameState,
      'move-to-front',
      getActiveResolutionDecisionToken(gameState.activeResolution, gameState.stage ?? ''),
    );
    if (typeof choiceResult !== 'string') {
      resolvePendingAbilityQueue(gameState, '0', choiceResult.initialCount);
    }

    expect(gameState.playerField.energyLine.length).toBe(0);
    expect(gameState.playerField.frontLine[0].gameCardId).toBe(cardToPlay.gameCardId);
    expect(gameState.playerField.frontLine[0].restForDuration).toBe(0);
  });

  it('should charge AP when raiding a card', () => {
    const { gameState } = setupRaidTest();

    // Give player 2 AP
    gameState.playerField.apLine[0].isAvailable = true;
    gameState.playerField.apLine[0].isUsed = false;
    gameState.playerField.apLine[1].isAvailable = true;
    gameState.playerField.apLine[1].isUsed = false;
    gameState.playerField.apAvailable = 2;

    const cardToPlay = gameState.playerField.hand[0];
    const targetCard = gameState.playerField.frontLine[0];
    const initialAp = gameState.playerField.apAvailable;
    const apCost = cardToPlay.apCost;

    raidMoves.raidCard(gameState, '0', {
      handCardId: cardToPlay.gameCardId,
      targetCardId: targetCard.gameCardId,
      targetZone: 'frontLine',
    });

    expect(gameState.playerField.apAvailable).toBe(initialAp - apCost);
    const usedApCount = gameState.playerField.apLine.filter((c) => c.isUsed).length;
    expect(usedApCount).toBe(apCost);
  });

  it('should allow Player 2 to raid a character in front line', () => {
    const gameState = createTestGameState();
    // Setup Player 2 (ID '1')
    gameState.playerTwoField = {
      ...gameState.playerTwoField,
      frontLine: [createTestCard({ name: 'UAT-01-001', color: 'yellow' })],
      hand: [createRaidCard('yellow')],
      energyAvailable: 5,
      apAvailable: 5,
    };

    const cardToPlay = gameState.playerTwoField.hand[0];
    const targetCard = gameState.playerTwoField.frontLine[0];

    raidMoves.raidCard(gameState, '1', {
      handCardId: cardToPlay.gameCardId,
      targetCardId: targetCard.gameCardId,
      targetZone: 'frontLine',
    });

    expect(gameState.playerTwoField.hand.length).toBe(0);
    expect(gameState.playerTwoField.frontLine[0].gameCardId).toBe(cardToPlay.gameCardId);
    expect(gameState.playerTwoField.frontLine[0].isRaided).toBe(true);
  });

  it('should allow a player to raid a character by name matching', () => {
    const { gameState } = setupRaidTest();
    const raidCardInHand = gameState.playerField.hand[0];

    // Set raid targets to a name instead of a number
    raidCardInHand.raidTargets = ['Link-Bot'];

    const targetCard = gameState.playerField.frontLine[0];
    // Ensure the target card has the matching name but a different card number
    targetCard.name = 'Link-Bot';
    targetCard.cardNumber = 'DIFFERENT-NUMBER';

    raidMoves.raidCard(gameState, '0', {
      handCardId: raidCardInHand.gameCardId,
      targetCardId: targetCard.gameCardId,
      targetZone: 'frontLine',
    });

    expect(gameState.playerField.hand.length).toBe(0);
    expect(gameState.playerField.frontLine[0].gameCardId).toBe(raidCardInHand.gameCardId);
    expect(gameState.playerField.frontLine[0].isRaided).toBe(true);
  });

  it('should trigger onPlayed ability when raiding a card', () => {
    const { gameState } = setupRaidTest();
    const cardToPlay: Card = {
      ...gameState.playerField.hand[0],
      abilities: [
        {
          id: 'test-raid-played',
          timing: 'onPlayed',
          description: 'When Played: Draw 1',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    };
    gameState.playerField.hand[0] = cardToPlay;
    const initialHandSize = gameState.playerField.hand.length;
    const targetCard = gameState.playerField.frontLine[0];

    raidMoves.raidCard(gameState, '0', {
      handCardId: cardToPlay.gameCardId,
      targetCardId: targetCard.gameCardId,
      targetZone: 'frontLine',
    });

    // Verify Draw 1 happened (Hand size stays same because 1 played, 1 drawn)
    expect(gameState.playerField.hand.length).toBe(initialHandSize);
    expect(gameState.playerField.frontLine[0].isRaided).toBe(true);
  });

  it('should trigger conditional onPlayed ability based on isRaided status', () => {
    const { gameState } = setupRaidTest();
    const cardToPlay = createTestCard({
      ...gameState.playerField.hand[0],
      abilities: [
        {
          id: 'test-raid-conditional',
          timing: 'onPlayed',
          description: 'If Raided, gain 1000 BP',
          conditions: [{ type: 'isRaided' }],
          actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
        },
      ],
    });
    gameState.playerField.hand[0] = cardToPlay;
    const targetCard = gameState.playerField.frontLine[0];

    raidMoves.raidCard(gameState, '0', {
      handCardId: cardToPlay.gameCardId,
      targetCardId: targetCard.gameCardId,
      targetZone: 'frontLine',
    });

    // Verify BP gain (automatic via raidCard -> executeRaid -> triggerAbilities)
    expect(resolvedBpDelta(gameState, gameState.playerField.frontLine[0])).toBe(1000);
    expect(gameState.playerField.frontLine[0].isRaided).toBe(true);
  });

  it('should clear pendingRaidCardId when cancelRaid is called', () => {
    const { gameState } = setupRaidTest();
    const cardId = 'test-card-123';
    gameState.pendingRaidCardId = cardId;

    raidMoves.cancelRaid?.(gameState);

    expect(gameState.pendingRaidCardId).toBe('');
  });
});

import { CardCondition } from '@core-types';
import { describe, it, expect } from 'vitest';
import { createTestGameState, createTestCard, createTestAbility } from '../../test/factories';
import { cardExistsHandler } from './cardExists';
import { CardExistsConditionSchema } from '../../../types/rules/conditions/field/cardExists';

describe('cardExistsHandler', () => {
  const sourceCardId = 'source-id';

  it('counts all distinct printed types after eligibility and exact source exclusion', () => {
    const G = createTestGameState();
    const draw = createTestAbility({ timing: 'onTrigger', triggerType: 'draw' });
    G.playerField.sidelined = [
      createTestCard({
        gameCardId: sourceCardId,
        type: 'event',
        abilities: [createTestAbility({ timing: 'onTrigger', triggerType: 'final' })],
      }),
      createTestCard({
        type: 'event',
        abilitiesSuppressed: true,
        abilities: [draw, draw, createTestAbility({ timing: 'onTrigger', triggerType: 'special' })],
      }),
      createTestCard({ type: 'event', abilities: [draw] }),
      createTestCard({
        type: 'event',
        tempAbilities: [createTestAbility({ timing: 'onTrigger', triggerType: 'color' })],
      }),
      createTestCard({
        type: 'character',
        abilities: [createTestAbility({ timing: 'onTrigger', triggerType: 'get' })],
      }),
    ];

    const condition = CardExistsConditionSchema.parse({
      type: 'cardExists',
      distinctBy: { property: 'triggerType' },
      count: 2,
      operator: '==',
      restrictions: { zones: ['sidelined'], type: 'event', excludeSource: true },
    });
    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);
    expect(
      cardExistsHandler(
        G,
        {
          ...condition,
          count: 3,
          restrictions: { ...condition.restrictions, excludeSource: false },
        },
        sourceCardId,
        '0',
      ),
    ).toBe(true);
    expect(CardExistsConditionSchema.safeParse({ ...condition, operator: undefined }).success).toBe(
      false,
    );
    expect(
      CardExistsConditionSchema.safeParse({
        ...condition,
        distinctBy: { property: 'triggerType', tokenContains: 'draw' },
      }).success,
    ).toBe(false);
  });

  it.each([
    ['uses the current turn outside combat or resolution', '0', undefined, true],
    ['uses the explicit turn when supplied', '1', '0', true],
    ['includes the opponent’s bonus on their turn', '1', undefined, false],
  ])('%s when comparing BP to base BP', (_, currentTurnPlayerId, turnPlayerId, expected) => {
    const G = createTestGameState();
    G.turnPlayerId = currentTurnPlayerId;
    G.playerTwoField.frontLine.push(
      createTestCard({
        power: 4000,
        tempBP: -1000,
        abilities: [
          createTestAbility({
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
          }),
        ],
      }),
    );

    const condition: CardCondition = {
      type: 'cardExists',
      targetField: 'opponent',
      restrictions: { zones: ['frontLine'], bpBelowBase: true },
    };
    const context = turnPlayerId === undefined ? undefined : { playerId: '0', turnPlayerId };

    expect(cardExistsHandler(G, condition, sourceCardId, '0', context)).toBe(expected);
  });

  it('should return true if a card with the matching name exists (Player 1)', () => {
    const G = createTestGameState();
    const card = createTestCard({ name: 'Matching Card', gameCardId: 'card-1' });
    G.playerField.frontLine.push(card);

    const condition: CardCondition = {
      type: 'cardExists',
      targetCardName: 'Matching Card',
    };

    const result = cardExistsHandler(G, condition, sourceCardId, '0');
    expect(result).toBe(true);
  });

  it('should return false if no card with the matching name exists (Player 1)', () => {
    const G = createTestGameState();
    const card = createTestCard({ name: 'Other Card', gameCardId: 'card-1' });
    G.playerField.frontLine.push(card);

    const condition: CardCondition = {
      type: 'cardExists',
      targetCardName: 'Matching Card',
    };

    const result = cardExistsHandler(G, condition, sourceCardId, '0');
    expect(result).toBe(false);
  });

  it('should work correctly for Player 2 (Symmetry)', () => {
    const G = createTestGameState();
    const card = createTestCard({ name: 'Matching Card', gameCardId: 'card-2' });
    G.playerTwoField.frontLine.push(card);

    const condition: CardCondition = {
      type: 'cardExists',
      targetCardName: 'Matching Card',
    };

    const result = cardExistsHandler(G, condition, sourceCardId, '1');
    expect(result).toBe(true);
  });

  it('should check for affinity', () => {
    const G = createTestGameState();
    const card = createTestCard({ affinities: 'Skyborn', gameCardId: 'card-1' });
    G.playerField.frontLine.push(card);

    const condition: CardCondition = {
      type: 'cardExists',
      targetAffinity: 'Skyborn',
    };

    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);

    const failCondition: CardCondition = {
      type: 'cardExists',
      targetAffinity: 'Human',
    };
    expect(cardExistsHandler(G, failCondition, sourceCardId, '0')).toBe(false);
  });

  it('uses restriction targetField for scanning when condition targetField is omitted', () => {
    const G = createTestGameState();
    G.playerTwoField.frontLine = [
      createTestCard({
        gameCardId: 'opponent-impact',
        keywords: { impact: { name: 'impact', value: 1 } },
      }),
    ];

    expect(
      cardExistsHandler(
        G,
        {
          type: 'cardExists',
          restrictions: {
            targetField: 'opponent',
            hasEffectiveKeyword: 'impact',
          },
        },
        sourceCardId,
        '0',
      ),
    ).toBe(true);
  });

  it('finds the current attacking opponent with effective Impact', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'opponent-attacker',
      keywords: { 'impact+': { name: 'impact+', value: 1 } },
    });
    const nonAttacker = createTestCard({
      gameCardId: 'opponent-non-attacker',
      keywords: { impact: { name: 'impact', value: 1 } },
    });
    G.playerTwoField.frontLine = [attacker, nonAttacker];
    G.combatState.attackerId = '1';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';

    const condition: CardCondition = {
      type: 'cardExists',
      restrictions: {
        currentAttacker: true,
        targetField: 'opponent',
        hasEffectiveKeyword: 'impact',
      },
    };

    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);

    G.fieldEffects.push({
      type: 'keywordRemoval',
      targetMode: 'restriction',
      keyword: 'impact+',
      targetRestrictions: { targetField: 'opponent', zones: ['frontLine'] },
      sourceCardId: 'event-source',
      playerId: '0',
      duration: 'turn',
    });
    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(false);
  });

  it('matches cards by any usable trigger ability presence', () => {
    const G = createTestGameState();
    G.playerField.frontLine.push(
      createTestCard({
        gameCardId: 'trigger-card',
        abilities: [
          createTestAbility({
            id: 'trigger-card-on-trigger',
            timing: 'onTrigger',
            triggerType: 'draw',
          }),
        ],
      }),
      createTestCard({
        gameCardId: 'no-trigger-card',
        abilities: [
          createTestAbility({
            id: 'no-trigger-card-continuous',
            timing: 'continuous',
          }),
        ],
      }),
    );

    expect(
      cardExistsHandler(
        G,
        {
          type: 'cardExists',
          restrictions: { hasAnyTrigger: true },
          operator: '>=',
          count: 1,
        },
        sourceCardId,
        '0',
      ),
    ).toBe(true);
    expect(
      cardExistsHandler(
        G,
        {
          type: 'cardExists',
          restrictions: { hasAnyTrigger: false },
          operator: '>=',
          count: 2,
        },
        sourceCardId,
        '0',
      ),
    ).toBe(false);
  });

  it('matches only cards played this turn when restrictions.onlyTurnPlayed is true', () => {
    const G = createTestGameState();
    G.playerField.frontLine.push(
      createTestCard({ gameCardId: 'played-card', name: 'Played Card' }),
      createTestCard({ gameCardId: 'not-played-card', name: 'Not Played Card' }),
    );
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId: 'played-card',
      zone: 'frontLine',
      playerId: '0',
      cardType: 'character',
    });

    expect(
      cardExistsHandler(
        G,
        {
          type: 'cardExists',
          restrictions: { onlyTurnPlayed: true },
          count: 1,
          operator: '==',
        },
        sourceCardId,
        '0',
      ),
    ).toBe(true);
    expect(
      cardExistsHandler(
        G,
        {
          type: 'cardExists',
          restrictions: { onlyTurnPlayed: true },
          count: 2,
          operator: '==',
        },
        sourceCardId,
        '0',
      ),
    ).toBe(false);
  });

  it('should check for property values (BP/Power)', () => {
    const G = createTestGameState();
    const card = createTestCard({ power: 5000, gameCardId: 'card-1' });
    G.playerField.frontLine.push(card);

    const condition: CardCondition = {
      type: 'cardExists',
      checkProperty: 'power',
      operator: '>=',
      value: 5000,
    };

    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);

    const failCondition: CardCondition = {
      type: 'cardExists',
      checkProperty: 'power',
      operator: '>',
      value: 5000,
    };
    expect(cardExistsHandler(G, failCondition, sourceCardId, '0')).toBe(false);
  });

  it('should check for requiredEnergy', () => {
    const G = createTestGameState();
    const card = createTestCard({ requiredEnergy: 3, gameCardId: 'card-1' });
    G.playerField.energyLine.push(card);

    const condition: CardCondition = {
      type: 'cardExists',
      checkProperty: 'requiredEnergy',
      operator: '==',
      value: 3,
    };

    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);
  });

  it('respects explicit sidelined zone restrictions', () => {
    const G = createTestGameState();
    const sidelinedCard = createTestCard({
      name: 'SampleBO',
      type: 'event',
      gameCardId: 'sampleEvent-event',
    });
    G.playerField.sidelined.push(sidelinedCard);

    const condition: CardCondition = {
      type: 'cardExists',
      restrictions: {
        zones: ['sidelined'],
        name: 'SampleBO',
        type: 'event',
      },
    };

    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);
  });

  it('should handle count and operator', () => {
    const G = createTestGameState();
    const card1 = createTestCard({ name: 'A', gameCardId: 'card-1' });
    const card2 = createTestCard({ name: 'A', gameCardId: 'card-2' });
    G.playerField.frontLine.push(card1);
    G.playerField.energyLine.push(card2);

    const condition: CardCondition = {
      type: 'cardExists',
      targetCardName: 'A',
      count: 2,
      operator: '>=',
    };

    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);

    const failCondition: CardCondition = {
      type: 'cardExists',
      targetCardName: 'A',
      count: 3,
      operator: '>=',
    };
    expect(cardExistsHandler(G, failCondition, sourceCardId, '0')).toBe(false);
  });

  it('counts distinct matches when restrictions.uniqueProperty is present', () => {
    const G = createTestGameState();
    G.playerField.sidelined.push(
      createTestCard({
        name: 'Pilot Two',
        color: 'red',
        requiredEnergy: 2,
        gameCardId: 'fixtureEV-2a',
      }),
      createTestCard({
        name: 'Pilot Two',
        color: 'red',
        requiredEnergy: 2,
        gameCardId: 'fixtureEV-2b',
      }),
      createTestCard({
        name: 'Pilot Two',
        color: 'red',
        requiredEnergy: 3,
        gameCardId: 'fixtureEV-3',
      }),
    );

    const condition: CardCondition = {
      type: 'cardExists',
      count: 2,
      operator: '>=',
      restrictions: {
        zones: ['sidelined'],
        name: 'Pilot Two',
        color: ['red'],
        uniqueProperty: 'requiredEnergy',
      },
    };

    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);

    const strictCondition: CardCondition = {
      ...condition,
      count: 3,
    };
    expect(cardExistsHandler(G, strictCondition, sourceCardId, '0')).toBe(false);
  });

  it('counts cards with the same card number as the source card', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'source-father',
      cardNumber: 'UE09BT/FMA-1-079',
    });
    const matchingFieldCard = createTestCard({
      gameCardId: 'field-father',
      cardNumber: 'UE09BT/FMA-1-079',
    });
    const otherFieldCard = createTestCard({
      gameCardId: 'other-field-card',
      cardNumber: 'UE09BT/FMA-1-080',
    });

    G.playerField.hand = [source];
    G.playerField.frontLine = [matchingFieldCard, otherFieldCard];

    const condition: CardCondition = {
      type: 'cardExists',
      count: 0,
      operator: '==',
      restrictions: {
        zones: ['frontLine', 'energyLine'],
        matchesSourceCardProperties: ['cardNumber'],
      },
    };

    expect(cardExistsHandler(G, condition, 'source-father', '0')).toBe(false);

    G.playerField.frontLine = [otherFieldCard];
    expect(cardExistsHandler(G, condition, 'source-father', '0')).toBe(true);
  });

  it('still applies other restrictions while counting distinct matches', () => {
    const G = createTestGameState();
    G.playerField.sidelined.push(
      createTestCard({
        name: 'Pilot Two',
        color: 'red',
        requiredEnergy: 2,
        gameCardId: 'fixtureEV-red-2',
      }),
      createTestCard({
        name: 'Pilot Two',
        color: 'blue',
        requiredEnergy: 3,
        gameCardId: 'fixtureEV-blue-3',
      }),
      createTestCard({
        name: 'Not FixtureEV',
        color: 'red',
        requiredEnergy: 4,
        gameCardId: 'not-fixtureEV-4',
      }),
    );

    const condition: CardCondition = {
      type: 'cardExists',
      count: 2,
      operator: '>=',
      restrictions: {
        zones: ['sidelined'],
        name: 'Pilot Two',
        color: ['red'],
        uniqueProperty: 'requiredEnergy',
      },
    };

    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(false);
  });

  it('should combine multiple checks', () => {
    const G = createTestGameState();
    const card = createTestCard({
      name: 'Fighter',
      affinities: 'Skyborn',
      power: 5000,
      gameCardId: 'card-1',
    });
    G.playerField.frontLine.push(card);

    const condition: CardCondition = {
      type: 'cardExists',
      targetCardName: 'Fighter',
      targetAffinity: 'Skyborn',
      checkProperty: 'power',
      operator: '>=',
      value: 5000,
    };

    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);

    const mismatchAffinity: CardCondition = {
      ...condition,
      targetAffinity: 'Namekian',
    };
    expect(cardExistsHandler(G, mismatchAffinity, sourceCardId, '0')).toBe(false);
  });

  it('should exclude the source card if excludeSource is true', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ name: 'A', gameCardId: 'source-id' });
    const otherCard = createTestCard({ name: 'B', gameCardId: 'other-id' });
    G.playerField.frontLine = [sourceCard, otherCard];

    const condition: CardCondition = {
      type: 'cardExists',
      excludeSource: true,
    };

    // If it excludes source, it should find only 'other-id', matches.length = 1 > 0
    expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(true);

    // If we look for count 2, it should fail
    const condition2: CardCondition = {
      type: 'cardExists',
      excludeSource: true,
      count: 2,
      operator: '==',
    };
    expect(cardExistsHandler(G, condition2, 'source-id', '0')).toBe(false);

    // If we look for count 1, it should succeed
    const condition3: CardCondition = {
      type: 'cardExists',
      excludeSource: true,
      count: 1,
      operator: '==',
    };
    expect(cardExistsHandler(G, condition3, 'source-id', '0')).toBe(true);
  });

  it('should exclude the source card if targetCardName is "another"', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ name: 'A', gameCardId: 'source-id' });
    G.playerField.frontLine = [sourceCard];

    const condition: CardCondition = {
      type: 'cardExists',
      targetCardName: 'another',
    };

    expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(false);
  });

  it('should match only the source card if isSource is true in restrictions', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({
      name: 'SampleAG',
      gameCardId: 'source-id',
      requiredEnergy: 5,
    });
    const otherCard = createTestCard({ name: 'SampleAG', gameCardId: 'other-id', requiredEnergy: 5 });
    G.playerField.frontLine = [sourceCard, otherCard];

    const condition: CardCondition = {
      type: 'cardExists',
      restrictions: {
        isSource: true,
        effectiveRequiredEnergyMin: 5,
      },
    };

    expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(true);

    // If sourceCard required energy is less than 5, it should fail even though otherCard has 5
    sourceCard.requiredEnergy = 4;
    expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(false);
  });

  it('should match only the source card if isSource is true on condition', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ name: 'A', gameCardId: 'source-id' });
    const otherCard = createTestCard({ name: 'B', gameCardId: 'other-id' });
    G.playerField.frontLine = [sourceCard, otherCard];

    const condition: CardCondition = {
      type: 'cardExists',
      isSource: true,
      targetCardName: 'A',
    };

    expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(true);

    const conditionMismatch: CardCondition = {
      type: 'cardExists',
      isSource: true,
      targetCardName: 'B',
    };
    expect(cardExistsHandler(G, conditionMismatch, 'source-id', '0')).toBe(false);
  });

  it('distinguishes between boosted and unboosted copies of the same card with isSource: true (SampleAG multi-copy scenario)', () => {
    const G = createTestGameState();
    // Copy 1: boosted to effective required energy 6
    const boostedBoostedUnit = createTestCard({
      name: 'SampleAG',
      gameCardId: 'boostedUnit-boosted',
      requiredEnergy: 6,
    });
    // Copy 2: unboosted at base 4
    const unboostedBoostedUnit = createTestCard({
      name: 'SampleAG',
      gameCardId: 'boostedUnit-unboosted',
      requiredEnergy: 4,
    });
    G.playerField.frontLine = [boostedBoostedUnit, unboostedBoostedUnit];

    const conditionWithIsSource: CardCondition = {
      type: 'cardExists',
      restrictions: {
        isSource: true,
        name: 'SampleAG',
        effectiveRequiredEnergyMin: 5,
        zones: ['energyLine', 'frontLine'],
      },
    };

    // The boosted copy satisfies the condition
    expect(cardExistsHandler(G, conditionWithIsSource, 'boostedUnit-boosted', '0')).toBe(true);

    // The unboosted copy MUST NOT satisfy the condition
    expect(cardExistsHandler(G, conditionWithIsSource, 'boostedUnit-unboosted', '0')).toBe(false);
  });

  it('evaluates to false when both excludeSource and isSource are true', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ name: 'A', gameCardId: 'source-id' });
    G.playerField.frontLine = [sourceCard];

    const condition: CardCondition = {
      type: 'cardExists',
      excludeSource: true,
      isSource: true,
    };

    expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(false);
  });

  it('should check G.activeResolution.targets if checkProperty is "lastChosen"', () => {
    const G = createTestGameState();
    const card = createTestCard({ name: 'Pilot Two', gameCardId: 'fixtureEV-id' });
    G.playerField.frontLine.push(card);
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targets: ['fixtureEV-id'],
      actionIndex: 0,
    };

    const condition: CardCondition = {
      type: 'cardExists',
      checkProperty: 'lastChosen',
      targetCardName: 'Pilot Two',
    };

    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);

    const failCondition: CardCondition = {
      type: 'cardExists',
      checkProperty: 'lastChosen',
      targetCardName: 'Pilot One',
    };
    expect(cardExistsHandler(G, failCondition, sourceCardId, '0')).toBe(false);
  });

  it('uses an execution-scoped prior selection when provided', () => {
    const G = createTestGameState();
    const prior = createTestCard({ name: 'Prior', gameCardId: 'prior-id' });
    const current = createTestCard({ name: 'Current', gameCardId: 'current-id' });
    G.playerField.frontLine.push(prior, current);
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targets: ['current-id'],
      targetHistory: [['prior-id'], ['current-id']],
      actionIndex: 0,
    };

    const condition: CardCondition = {
      type: 'cardExists',
      checkProperty: 'lastChosen',
      targetCardName: 'Prior',
    };

    expect(
      cardExistsHandler(G, condition, sourceCardId, '0', {
        playerId: '0',
        lastChosenConditionTargetIds: ['prior-id'],
      }),
    ).toBe(true);
    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(false);
  });

  it('evaluates checkProperty: "lastChosen" against prior choice when current interactive selection is staged', () => {
    const G = createTestGameState();
    const fixtureDJ = createTestCard({ name: 'SampleDW SampleDX', gameCardId: 'fixtureDJ-id', apCost: 2 });
    const fodder = createTestCard({ name: 'Fodder', gameCardId: 'fodder-id', apCost: 0 });
    G.playerField.frontLine.push(fixtureDJ);
    G.playerField.hand.push(fodder);

    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targetHistory: [['fixtureDJ-id'], ['fodder-id']],
      targets: ['fodder-id'],
      actionIndex: 1,
    };

    const condition: CardCondition = {
      type: 'cardExists',
      checkProperty: 'lastChosen',
      restrictions: {
        apMin: 2,
      },
    };

    // Evaluates against SampleDW (apCost 2), not fodder (apCost 0)
    expect(
      cardExistsHandler(G, condition, sourceCardId, '0', {
        playerId: '0',
        lastChosenConditionTargetIds: ['fixtureDJ-id'],
      }),
    ).toBe(true);

    const failCondition: CardCondition = {
      type: 'cardExists',
      checkProperty: 'lastChosen',
      restrictions: {
        apMin: 3,
      },
    };
    expect(
      cardExistsHandler(G, failCondition, sourceCardId, '0', {
        playerId: '0',
        lastChosenConditionTargetIds: ['fixtureDJ-id'],
      }),
    ).toBe(false);
  });

  it('evaluates checkProperty: "lastChosen" against prior choice when optional follow-up is declined (empty targets)', () => {
    const G = createTestGameState();
    const fixtureDJ = createTestCard({ name: 'SampleDW SampleDX', gameCardId: 'fixtureDJ-id', apCost: 2 });
    G.playerField.frontLine.push(fixtureDJ);

    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targetHistory: [['fixtureDJ-id'], []],
      targets: [],
      actionIndex: 1,
    };

    const condition: CardCondition = {
      type: 'cardExists',
      checkProperty: 'lastChosen',
      restrictions: {
        apMin: 2,
      },
    };

    expect(
      cardExistsHandler(G, condition, sourceCardId, '0', {
        playerId: '0',
        lastChosenConditionTargetIds: ['fixtureDJ-id'],
      }),
    ).toBe(true);
  });

  it('should support restrictions (e.g., color filter)', () => {
    const G = createTestGameState();
    const yellowPilotOne = createTestCard({
      name: 'Pilot One',
      color: 'yellow',
      gameCardId: 'fixtureET-y',
    });
    const greenPilotOne = createTestCard({
      name: 'Pilot One',
      color: 'green',
      gameCardId: 'fixtureET-g',
    });
    G.playerField.frontLine.push(yellowPilotOne);
    G.playerField.energyLine.push(greenPilotOne);

    const condition: CardCondition = {
      type: 'cardExists',
      targetCardName: 'Pilot One',
      restrictions: {
        color: ['green', 'purple', 'red', 'blue'],
      },
    };

    // Should find the green one
    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);

    const onlyPurple: CardCondition = {
      type: 'cardExists',
      targetCardName: 'Pilot One',
      restrictions: {
        color: ['purple'],
      },
    };
    expect(cardExistsHandler(G, onlyPurple, sourceCardId, '0')).toBe(false);
  });

  describe('targetField opponent', () => {
    it('should return true if matching card exists on opponent field', () => {
      const G = createTestGameState();
      const card = createTestCard({ name: 'Opponent Card', color: 'yellow', gameCardId: 'opp-1' });
      G.playerTwoField.frontLine.push(card);

      const condition: CardCondition = {
        type: 'cardExists',
        targetField: 'opponent',
        targetCardName: 'Opponent Card',
      };

      const result = cardExistsHandler(G, condition, sourceCardId, '0');
      expect(result).toBe(true);
    });

    it('should return true if matching card exists on opponent energy line', () => {
      const G = createTestGameState();
      const card = createTestCard({ name: 'Opponent Card', gameCardId: 'opp-1' });
      G.playerTwoField.energyLine.push(card);

      const condition: CardCondition = {
        type: 'cardExists',
        targetField: 'opponent',
        targetCardName: 'Opponent Card',
      };

      const result = cardExistsHandler(G, condition, sourceCardId, '0');
      expect(result).toBe(true);
    });

    it('should correctly filter by restrictions (e.g., color)', () => {
      const G = createTestGameState();
      const yellowCard = createTestCard({ color: 'yellow', gameCardId: 'opp-y' });
      const redCard = createTestCard({ color: 'red', gameCardId: 'opp-r' });
      G.playerTwoField.frontLine.push(yellowCard);
      G.playerTwoField.energyLine.push(redCard);

      const condition: CardCondition = {
        type: 'cardExists',
        targetField: 'opponent',
        restrictions: {
          color: ['yellow', 'red'],
        },
      };

      expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);

      const blueCondition: CardCondition = {
        type: 'cardExists',
        targetField: 'opponent',
        restrictions: {
          color: ['blue'],
        },
      };
      expect(cardExistsHandler(G, blueCondition, sourceCardId, '0')).toBe(false);
    });

    it('should return false if opponent has no matching cards even if player does', () => {
      const G = createTestGameState();
      const matchingPlayerCard = createTestCard({ color: 'yellow', gameCardId: 'p-1' });
      G.playerField.frontLine.push(matchingPlayerCard);

      const condition: CardCondition = {
        type: 'cardExists',
        targetField: 'opponent',
        restrictions: {
          color: ['yellow'],
        },
      };

      const result = cardExistsHandler(G, condition, sourceCardId, '0');
      expect(result).toBe(false);
    });
  });

  describe('targetField', () => {
    it('should return true if matching card exists on opponent field via targetField', () => {
      const G = createTestGameState();
      G.playerTwoField.frontLine.push(
        createTestCard({ name: 'Opponent Card', gameCardId: 'opp-1' }),
      );

      const condition: CardCondition = {
        type: 'cardExists',
        targetField: 'opponent',
        targetCardName: 'Opponent Card',
      };

      expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);
    });

    it('should search both sides when targetField is any', () => {
      const G = createTestGameState();
      G.playerField.frontLine.push(createTestCard({ name: 'Self Card', gameCardId: 'self-1' }));
      G.playerTwoField.energyLine.push(
        createTestCard({ name: 'Opponent Card', gameCardId: 'opp-1' }),
      );

      const selfCondition: CardCondition = {
        type: 'cardExists',
        targetField: 'any',
        targetCardName: 'Self Card',
      };
      const opponentCondition: CardCondition = {
        type: 'cardExists',
        targetField: 'any',
        targetCardName: 'Opponent Card',
      };

      expect(cardExistsHandler(G, selfCondition, sourceCardId, '0')).toBe(true);
      expect(cardExistsHandler(G, opponentCondition, sourceCardId, '0')).toBe(true);
    });
  });

  it('counts face-up cards across both players deck and life areas', () => {
    const G = createTestGameState();
    G.playerField.deck = [
      createTestCard({ gameCardId: 'p0-deck-hidden', visibility: 'hidden' }),
      createTestCard({ gameCardId: 'p0-deck-public', visibility: 'public' }),
    ];
    G.playerField.life = [createTestCard({ gameCardId: 'p0-life-public', visibility: 'public' })];
    G.playerTwoField.deck = [
      createTestCard({ gameCardId: 'p1-deck-public', visibility: 'public' }),
    ];
    G.playerTwoField.life = [
      createTestCard({ gameCardId: 'p1-life-hidden', visibility: 'hidden' }),
    ];

    const condition: CardCondition = {
      type: 'cardExists',
      targetField: 'any',
      count: 3,
      operator: '>=',
      restrictions: {
        zones: ['deck', 'life'],
        visibility: 'public',
      },
    };

    expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);
    expect(cardExistsHandler(G, { ...condition, count: 4 }, sourceCardId, '0')).toBe(false);
  });

  it('should correctly handle the aura_bp_buff_self_count pattern (affinity, count, operator, excludeSource)', () => {
    const G = createTestGameState();
    const affinity = 'Integrity Knights';

    // Setup field: 1 source + 4 others (total 5)
    const sourceCard = createTestCard({
      name: 'Source',
      affinities: affinity,
      gameCardId: 'source-id',
    });
    const Knight1 = createTestCard({ name: 'Knight 1', affinities: affinity, gameCardId: 'k1' });
    const Knight2 = createTestCard({ name: 'Knight 2', affinities: affinity, gameCardId: 'k2' });
    const Knight3 = createTestCard({ name: 'Knight 3', affinities: affinity, gameCardId: 'k3' });
    const Knight4 = createTestCard({ name: 'Knight 4', affinities: affinity, gameCardId: 'k4' });

    G.playerField.frontLine = [sourceCard, Knight1, Knight2];
    G.playerField.energyLine = [Knight3, Knight4];

    const condition: CardCondition = {
      type: 'cardExists',
      targetAffinity: affinity,
      count: 4,
      operator: '>=',
      excludeSource: true,
    };

    // Case 1: 4 other cards with affinity exist -> Should be true
    expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(true);

    // Case 2: Only 3 other cards with affinity exist -> Should be false
    G.playerField.energyLine = [Knight3]; // Remove Knight 4
    expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(false);

    // Case 3: 4 other cards exist, but source is not the one we are excluding
    // (i.e. if we pass a different sourceCardId, the original source should count towards the affinity count)
    G.playerField.energyLine = [Knight3, Knight4]; // Back to 4 others
    // If we exclude 'k1', then 'source-id', 'k2', 'k3', 'k4' (total 4) still match affinity
    expect(cardExistsHandler(G, condition, 'k1', '0')).toBe(true);

    // Case 4: Verify count operator '>'
    const strictCondition: CardCondition = {
      ...condition,
      count: 4,
      operator: '>',
    };
    // 4 others is NOT > 4 -> Should be false
    expect(cardExistsHandler(G, strictCondition, 'source-id', '0')).toBe(false);

    // Add 5th other card
    const Knight5 = createTestCard({ name: 'Knight 5', affinities: affinity, gameCardId: 'k5' });
    G.playerField.frontLine.push(Knight5);
    // 5 others IS > 4 -> Should be true
    expect(cardExistsHandler(G, strictCondition, 'source-id', '0')).toBe(true);
  });

  describe('sameLine restriction', () => {
    it.each([
      { sourceZone: 'frontLine', candidateZone: 'energyLine', matches: true },
      { sourceZone: 'energyLine', candidateZone: 'frontLine', matches: true },
      { sourceZone: 'frontLine', candidateZone: 'frontLine', matches: false },
      { sourceZone: 'frontLine', candidateZone: 'sidelined', matches: false },
      { sourceZone: 'hand', candidateZone: 'energyLine', matches: false },
    ] as const)(
      'checks an opposite line when the source is in $sourceZone and the candidate in $candidateZone',
      ({ sourceZone, candidateZone, matches }) => {
        const G = createTestGameState();
        G.playerField[sourceZone].push(createTestCard({ gameCardId: 'source-id' }));
        G.playerField[candidateZone].push(
          createTestCard({ name: 'Target', gameCardId: 'target-id' }),
        );
        const condition: CardCondition = {
          type: 'cardExists',
          targetCardName: 'Target',
          restrictions: { sameLine: false, zones: [candidateZone] },
        };

        expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(matches);
      },
    );

    it('should match if source and target are on the same line (frontLine)', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({ name: 'Source', gameCardId: 'source-id' });
      const targetCard = createTestCard({ name: 'Target', gameCardId: 'target-id' });
      G.playerField.frontLine = [sourceCard, targetCard];

      const condition: CardCondition = {
        type: 'cardExists',
        targetCardName: 'Target',
        restrictions: { sameLine: true },
      };

      expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(true);
    });

    it('should NOT match if source is on frontLine and target is on energyLine', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({ name: 'Source', gameCardId: 'source-id' });
      const targetCard = createTestCard({ name: 'Target', gameCardId: 'target-id' });
      G.playerField.frontLine = [sourceCard];
      G.playerField.energyLine = [targetCard];

      const condition: CardCondition = {
        type: 'cardExists',
        targetCardName: 'Target',
        restrictions: { sameLine: true },
      };

      expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(false);
    });

    it('should match if source and target are on the same line (energyLine)', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({ name: 'Source', gameCardId: 'source-id' });
      const targetCard = createTestCard({ name: 'Target', gameCardId: 'target-id' });
      G.playerField.energyLine = [sourceCard, targetCard];

      const condition: CardCondition = {
        type: 'cardExists',
        targetCardName: 'Target',
        restrictions: { sameLine: true },
      };

      expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(true);
    });

    it('should NOT match if source is not on the field', () => {
      const G = createTestGameState();
      const targetCard = createTestCard({ name: 'Target', gameCardId: 'target-id' });
      G.playerField.frontLine = [targetCard];
      // sourceCard is nowhere on field (e.g. it's an event being resolved from hand)

      const condition: CardCondition = {
        type: 'cardExists',
        targetCardName: 'Target',
        restrictions: { sameLine: true },
      };

      expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(false);
    });

    it('should combine correctly with excludeSource', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({ name: 'SampleAF', gameCardId: 'source-id' });
      const otherFixtureAF = createTestCard({ name: 'SampleAF', gameCardId: 'other-id' });
      G.playerField.frontLine = [sourceCard, otherFixtureAF];

      const condition: CardCondition = {
        type: 'cardExists',
        targetCardName: 'SampleAF',
        excludeSource: true,
        restrictions: { sameLine: true },
      };

      // Should find 'other-id' because it's SampleAF, same line, and not source
      expect(cardExistsHandler(G, condition, 'source-id', '0')).toBe(true);
    });

    it('should work for Player 2 (Symmetry)', () => {
      const G = createTestGameState();
      const sourceCard = createTestCard({ name: 'Source', gameCardId: 'source-id' });
      const targetCard = createTestCard({ name: 'Target', gameCardId: 'target-id' });
      G.playerTwoField.frontLine = [sourceCard, targetCard];

      const condition: CardCondition = {
        type: 'cardExists',
        targetCardName: 'Target',
        restrictions: { sameLine: true },
      };

      expect(cardExistsHandler(G, condition, 'source-id', '1')).toBe(true);
    });
  });

  describe('effectiveRequiredEnergy checkProperty', () => {
    it.each(['self', 'opponent'] as const)(
      'uses the %s field controller’s aura and excludes play-only reductions',
      (targetField) => {
        const G = createTestGameState();
        const field = targetField === 'self' ? G.playerField : G.playerTwoField;
        const guard = createTestCard({ gameCardId: 'guard', name: 'Guard', requiredEnergy: 4 });
        field.frontLine = [guard];
        field.energyLine = [
          createTestCard({
            gameCardId: 'provider',
            abilities: [
              createTestAbility({
                timing: 'continuous',
                actions: [
                  { type: 'reduceRequiredEnergy', target: 'all', amount: 1 },
                  { type: 'reduceRequiredEnergy', target: 'all', amount: 1, appliesTo: ['play'] },
                ],
              }),
            ],
          }),
        ];
        const condition: CardCondition = {
          type: 'cardExists',
          targetField,
          restrictions: { zones: ['frontLine'], name: 'Guard' },
          checkProperty: 'effectiveRequiredEnergy',
          operator: '==',
          value: 3,
        };
        expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(true);
        field.energyLine = [];
        expect(cardExistsHandler(G, condition, sourceCardId, '0')).toBe(false);
      },
    );

    it('should match based on effectiveRequiredEnergy if it exists', () => {
      const G = createTestGameState();
      const card = createTestCard({
        requiredEnergy: 5,
        gameCardId: 'c1',
        abilities: [
          createTestAbility({
            id: 'test',
            timing: 'continuous',
            passive: true,
            actions: [
              { type: 'reduceRequiredEnergy', target: 'self', amount: 2, restrictions: {} },
            ],
          }),
        ],
      });
      G.playerField.frontLine = [card];

      const condition: CardCondition = {
        type: 'cardExists',
        checkProperty: 'effectiveRequiredEnergy',
        operator: '<=',
        value: 3,
      };

      expect(cardExistsHandler(G, condition, 'source', '0')).toBe(true);

      condition.value = 2;
      expect(cardExistsHandler(G, condition, 'source', '0')).toBe(false);
    });

    it('should fallback to requiredEnergy if effectiveRequiredEnergy is missing', () => {
      const G = createTestGameState();
      const card = createTestCard({ requiredEnergy: 5, gameCardId: 'c1' });
      G.playerField.frontLine = [card];

      const condition: CardCondition = {
        type: 'cardExists',
        checkProperty: 'effectiveRequiredEnergy',
        operator: '==',
        value: 5,
      };

      expect(cardExistsHandler(G, condition, 'source', '0')).toBe(true);
    });
  });
});

describe('continuous count contributions', () => {
  function fixtureDX(id: string) {
    return createTestCard({
      gameCardId: id,
      name: 'SampleEL',
      cardNumber: 'UE20BT/TSK-2-008',
      affinities: 'SampleGroup',
      abilities: [
        createTestAbility({
          id: `${id}-count-contribution`,
          timing: 'continuous',
          countContribution: { amount: 1, restrictions: { affinity: 'SampleGroup' } },
        }),
      ],
    });
  }

  const sampleGroupCount = (count: number, zones: ('frontLine' | 'energyLine')[] = ['frontLine']) => ({
    type: 'cardExists' as const,
    count,
    operator: '>=' as const,
    restrictions: { affinity: 'SampleGroup', zones },
  });

  it('adds one for each eligible SampleEL already in a controller ability count', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [fixtureDX('fixtureDX-a'), fixtureDX('fixtureDX-b')];

    expect(cardExistsHandler(G, sampleGroupCount(4), 'hell-flare', '0')).toBe(true);
  });

  it('does not add SampleEL when the count excludes it or its queried zone', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [fixtureDX('fixtureDX-front')];
    G.playerField.energyLine = [fixtureDX('fixtureDX-energy')];

    expect(cardExistsHandler(G, { ...sampleGroupCount(2), excludeSource: true }, 'fixtureDX-front', '0')).toBe(
      false,
    );
    expect(cardExistsHandler(G, sampleGroupCount(2, ['frontLine']), 'hell-flare', '0')).toBe(true);
    expect(cardExistsHandler(G, sampleGroupCount(3, ['frontLine']), 'hell-flare', '0')).toBe(false);
  });

  it('does not apply a controller contribution to opponent or distinct counts', () => {
    const G = createTestGameState();
    G.playerTwoField.frontLine = [fixtureDX('opponent-fixtureDX')];

    expect(
      cardExistsHandler(G, { ...sampleGroupCount(2), targetField: 'opponent' }, 'opponent-ability', '0'),
    ).toBe(false);
    expect(
      cardExistsHandler(
        G,
        {
          ...sampleGroupCount(2),
          restrictions: { affinity: 'SampleGroup', zones: ['frontLine'], uniqueProperty: 'cardNumber' },
        },
        'opponent-ability',
        '1',
      ),
    ).toBe(false);
  });
});

describe('distinct affinity tokens', () => {
  const condition = CardExistsConditionSchema.parse({
    type: 'cardExists',
    operator: '==',
    count: 3,
    distinctBy: { property: 'affinities', tokenContains: 'High School' },
    excludeSource: true,
  });

  it('counts unique school tokens across both lines after filtering eligible cards', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'source', affinities: 'Southpoint High School' }),
      createTestCard({ gameCardId: 'setter', affinities: 'Hillside High School | Setter' }),
      createTestCard({
        gameCardId: 'blocker',
        affinities: '[HILLSIDE HIGH SCHOOL] ｜ Middle Blocker',
      }),
    ];
    G.playerField.energyLine = [
      createTestCard({
        gameCardId: 'site',
        type: 'site',
        affinities: 'Northpoint High School / Westpoint Academy High School',
      }),
      createTestCard({ gameCardId: 'untagged', affinities: '-' }),
    ];
    G.playerField.hand = [createTestCard({ affinities: 'Fieldside High School' })];
    G.playerTwoField.frontLine = [
      createTestCard({ affinities: 'Eastpoint Academy High School' }),
    ];

    expect(cardExistsHandler(G, condition, 'source', '0')).toBe(true);
    expect(
      cardExistsHandler(G, { ...condition, excludeSource: false, count: 4 }, 'source', '0'),
    ).toBe(true);
  });

  it('requires a count comparison and rejects competing distinct and scalar checks', () => {
    for (const overrides of [
      { count: undefined },
      { operator: undefined },
      { checkProperty: 'power' },
      { value: 3000 },
      { restrictions: { uniqueProperty: 'name' } },
    ]) {
      expect(CardExistsConditionSchema.safeParse({ ...condition, ...overrides }).success).toBe(
        false,
      );
    }
  });
});

it('distinguishes the effective-name aggregate from affinity tokens and raw properties', () => {
  const authored = {
    type: 'cardExists',
    operator: '==',
    count: 2,
    distinctBy: { property: 'effectiveName' },
    restrictions: { affinity: 'The Sample Squad' },
  };
  expect(CardExistsConditionSchema.parse(authored)).toEqual(authored);
  expect(
    CardExistsConditionSchema.safeParse({
      ...authored,
      distinctBy: { ...authored.distinctBy, tokenContains: 'Squad' },
    }).success,
  ).toBe(false);
  expect(
    CardExistsConditionSchema.safeParse({
      ...authored,
      restrictions: { ...authored.restrictions, uniqueProperty: 'name' },
    }).success,
  ).toBe(false);
});

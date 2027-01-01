import { CardCondition, GameEvent } from '@core-types';
import { createTestCard } from '../../test/factories';
import { describe, it, expect } from 'vitest';
import { historyCheckHandler } from './historyCheck';
import type { ConditionBranch } from './types';
import { createTestGameState } from '../../test/factories';
import { AttackDeclaredEventSchema } from '../../../types/gameEvent/attackDeclared';
import { matchesRestrictions } from '../queries/matchesRestrictions';

describe('historyCheckHandler', () => {
  it('ignores repeated attacks by the source but counts a departed copy with the same name', () => {
    const G = createTestGameState();
    const event = AttackDeclaredEventSchema.parse({
      type: 'attackDeclared',
      attackerId: 'source',
      playerId: '0',
      cardSnapshot: { cardNumber: 'TEST-1', name: 'Twin', type: 'character' },
    });
    const condition = {
      type: 'historyCheck',
      value: 'attackedThisTurn',
      targetField: 'self',
      restrictions: { excludeSource: true },
      count: 0,
      operator: '==',
    } as const;
    G.turnHistory.events.push(
      event,
      { ...event },
      { ...event, attackerId: 'enemy', playerId: '1' },
    );
    expect(historyCheckHandler(G, condition, 'source', '0')).toBe(true);
    G.turnHistory.events.push({ ...event, attackerId: 'departed' });
    expect(historyCheckHandler(G, condition, 'source', '0')).toBe(false);
    expect(
      historyCheckHandler(
        G,
        {
          ...condition,
          count: 1,
          restrictions: {
            anyOf: [{ excludeSource: true, name: 'Twin' }],
          },
        },
        'source',
        '0',
      ),
    ).toBe(true);
  });

  it('matches the declared name and type after the attacker gains a type in hand', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', name: 'Printed', type: 'character' });
    G.playerField.hand = [attacker];
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 'provider',
        abilities: [
          {
            id: 'grant-event',
            timing: 'continuous',
            actions: [
              {
                type: 'addEffectiveType',
                effectiveType: 'event',
                restrictions: { type: 'character' },
                targetZones: ['hand'],
              },
            ],
          },
        ],
      }),
    ];
    G.turnHistory.events.push({
      type: 'attackDeclared',
      attackerId: attacker.gameCardId,
      playerId: '0',
      cardSnapshot: {
        cardNumber: 'TEST-1',
        name: 'Printed',
        effectiveName: 'Declared',
        type: 'character',
      },
    });
    const condition = { type: 'historyCheck', value: 'attackedThisTurn' } as const;
    const matches = (name: string, type: 'character' | 'event') =>
      historyCheckHandler(
        G,
        { ...condition, restrictions: { name, type, excludeSource: true } },
        'source',
        '0',
      );
    expect(matchesRestrictions(attacker, { type: 'event' }, { G, playerId: '0' })).toBe(true);
    expect(matches('Declared', 'character')).toBe(true);
    expect(matches('Printed', 'character')).toBe(false);
    expect(matches('Declared', 'event')).toBe(false);
  });

  it('matches event-time attackers after departure and counts distinct names', () => {
    const G = createTestGameState();
    G.turnHistory.events.push({
      type: 'attackDeclared',
      attackerId: 'departed-ooo',
      playerId: '0',
      cardSnapshot: {
        cardNumber: 'KMR-1-001',
        name: 'SampleDR SampleDS',
        aliases: ['SampleDR'],
        type: 'character',
      },
    });
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'attackedThisTurn',
      targetCardName: 'SampleDR',
      targetField: 'self',
    };
    expect(historyCheckHandler(G, condition, 'medal', '0')).toBe(true);
    expect(historyCheckHandler(G, { ...condition, targetField: 'opponent' }, 'medal', '0')).toBe(
      false,
    );
    expect(
      historyCheckHandler(
        G,
        { ...condition, count: 1, restrictions: { uniqueProperty: 'name' } },
        'medal',
        '0',
      ),
    ).toBe(true);
  });

  it('counts declarations by recorded line and side while still reading legacy records', () => {
    const G = createTestGameState();
    const legacy = AttackDeclaredEventSchema.parse({
      type: 'attackDeclared',
      attackerId: 'legacy-attacker',
      playerId: '0',
      cardSnapshot: { cardNumber: 'TEST-1', name: 'Legacy', type: 'character' },
    });
    G.playerField.energyLine = [createTestCard({ gameCardId: legacy.attackerId })];
    G.turnHistory.events.push(
      legacy,
      { ...legacy, attackerId: 'departed-own-attacker', attackerZone: 'frontLine' },
      { ...legacy, attackerId: 'opposing-attacker', playerId: '1', attackerZone: 'energyLine' },
    );
    expect(AttackDeclaredEventSchema.safeParse({ ...legacy, attackerZone: 'hand' }).success).toBe(
      false,
    );

    const ownAttack = {
      type: 'historyCheck',
      value: 'attackedThisTurn',
      targetField: 'self',
      operator: '==',
    } as const;
    expect(historyCheckHandler(G, { ...ownAttack, count: 2 }, 'source', '0')).toBe(true);
    expect(
      historyCheckHandler(G, { ...ownAttack, from: 'energyLine', count: 0 }, 'source', '0'),
    ).toBe(true);
    expect(
      historyCheckHandler(G, { ...ownAttack, from: 'frontLine', count: 1 }, 'source', '0'),
    ).toBe(true);
    expect(
      historyCheckHandler(
        G,
        { ...ownAttack, from: 'energyLine', targetField: 'opponent', count: 1 },
        'source',
        '0',
      ),
    ).toBe(true);
  });

  it('fails closed for legacy Raid predicates but preserves independent anyOf branches', () => {
    const G = createTestGameState();
    G.turnHistory.events.push({
      type: 'reveal',
      cardId: 'legacy-reveal',
      playerId: '0',
      from: 'deck',
      cardSnapshot: {
        cardNumber: 'LEGACY-001',
        name: 'Legacy Non-Raid',
        baseRequiredEnergy: 1,
        apCost: 1,
        type: 'character',
        color: 'yellow',
      },
    });
    const base = {
      type: 'historyCheck' as const,
      value: 'revealedThisTurn' as const,
      restrictions: { hasRaid: true },
    };
    expect(historyCheckHandler(G, base, 'source', '0')).toBe(false);
    expect(
      historyCheckHandler(
        G,
        { ...base, restrictions: { anyOf: [{ name: 'Legacy Non-Raid' }, { hasRaid: true }] } },
        'source',
        '0',
      ),
    ).toBe(true);

    const knownNonRaid = G.turnHistory.events[0];
    if (knownNonRaid.type === 'reveal' && knownNonRaid.cardSnapshot) {
      knownNonRaid.cardSnapshot.raidMetadata = 'nonRaid';
    }
    expect(
      historyCheckHandler(G, { ...base, restrictions: { hasRaid: false } }, 'source', '0'),
    ).toBe(true);
    expect(
      historyCheckHandler(G, { ...base, restrictions: { excludeRaid: true } }, 'source', '0'),
    ).toBe(true);
  });

  it('should handle sidelinedThisTurn', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'historyCheck', value: 'sidelinedThisTurn' };

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(false);
    G.turnHistory.sidelinedThisTurn = true;
    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(true);
  });

  it('should handle noSidelinedThisTurn', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'historyCheck', value: 'noSidelinedThisTurn' };

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(true);
    G.turnHistory.sidelinedThisTurn = true;
    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(false);
  });

  it('should handle opponentSidelinedThisTurn', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'historyCheck', value: 'opponentSidelinedThisTurn' };

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(false);

    const opponentCard = createTestCard({ color: 'blue' });
    opponentCard.gameCardId = 'opp-card';
    G.playerTwoField.sidelined.push(opponentCard);
    G.turnHistory.events.push({
      type: 'sidelined',
      cardId: 'opp-card',
      playerId: '1',
    });

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(true);
    expect(historyCheckHandler(G, condition, 'sourceId', '1')).toBe(false);
  });

  it('should support restrictions for opponentSidelinedThisTurn events', () => {
    const G = createTestGameState();
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'opponentSidelinedThisTurn',
      restrictions: { type: 'character' },
    };

    const opponentEvent = createTestCard({ color: 'blue' });
    opponentEvent.gameCardId = 'opp-event';
    opponentEvent.type = 'event';
    G.playerTwoField.sidelined.push(opponentEvent);
    G.turnHistory.events.push({
      type: 'sidelined',
      cardId: 'opp-event',
      playerId: '1',
    });

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(false);

    const opponentCharacter = createTestCard({ color: 'blue' });
    opponentCharacter.gameCardId = 'opp-character';
    opponentCharacter.type = 'character';
    G.playerTwoField.sidelined.push(opponentCharacter);
    G.turnHistory.events.push({
      type: 'sidelined',
      cardId: 'opp-character',
      playerId: '1',
    });

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(true);
  });

  it.each([
    ['frontLine', true],
    ['energyLine', true],
    ['resolution', false],
    ['life', false],
    ['hand', false],
    ['deck', false],
    ['under', false],
  ] as const)('counts an opponent sideline entry from %s as sidelining: %s', (from, counted) => {
    const G = createTestGameState();
    G.playerTwoField.sidelined.push(createTestCard({ gameCardId: 'opponent-character' }));
    G.turnHistory.events.push({
      type: 'sidelined',
      cardId: 'opponent-character',
      playerId: '1',
      from,
    });

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'opponentSidelinedThisTurn',
      restrictions: { type: 'character' },
    };
    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(counted);
    expect(
      historyCheckHandler(G, { ...condition, count: 0, operator: '==' }, 'sourceId', '0'),
    ).toBe(!counted);
  });

  it('should handle noOpponentSidelinedThisTurn', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'historyCheck', value: 'noOpponentSidelinedThisTurn' };

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(true);

    const ownCard = createTestCard({ color: 'blue' });
    ownCard.gameCardId = 'own-card';
    G.playerField.sidelined.push(ownCard);
    G.turnHistory.events.push({
      type: 'sidelined',
      cardId: 'own-card',
      playerId: '0',
    });

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(true);

    const opponentCard = createTestCard({ color: 'blue' });
    opponentCard.gameCardId = 'opp-card';
    G.playerTwoField.sidelined.push(opponentCard);
    G.turnHistory.events.push({
      type: 'sidelined',
      cardId: 'opp-card',
      playerId: '1',
    });

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(false);
  });

  it('should handle sidelinedByThisCardThisTurn', () => {
    const G = createTestGameState();
    const sourceId = 'source-1';
    const condition: CardCondition = { type: 'historyCheck', value: 'sidelinedByThisCardThisTurn' };

    expect(historyCheckHandler(G, condition, sourceId, '0')).toBe(false);

    const event: GameEvent = {
      type: 'sidelined',
      cardId: 'other-card',
      playerId: '1',
      sourceCardId: sourceId,
    };
    G.turnHistory.events.push(event);
    expect(historyCheckHandler(G, condition, sourceId, '0')).toBe(true);
  });

  it('should handle sidelinedByOpponentAbility', () => {
    const G = createTestGameState();
    const myCardId = 'my-card';
    const oppCardId = 'opp-card';
    const condition: CardCondition = { type: 'historyCheck', value: 'sidelinedByOpponentAbility' };

    // No events
    expect(historyCheckHandler(G, condition, myCardId, '0')).toBe(false);

    // Sidelined by opponent
    const event: GameEvent = {
      type: 'sidelined',
      cardId: myCardId,
      playerId: '0',
      sourceCardId: oppCardId,
    };
    G.turnHistory.events.push(event);

    const oppCard = createTestCard({ color: 'blue' });
    oppCard.gameCardId = oppCardId;
    G.playerTwoField.frontLine.push(oppCard);

    expect(historyCheckHandler(G, condition, myCardId, '0')).toBe(true);

    // Sidelined by self
    G.turnHistory.events = [];
    G.playerTwoField.frontLine = [];
    const selfSourceId = 'my-source';
    const selfEvent: GameEvent = {
      type: 'sidelined',
      cardId: myCardId,
      playerId: '0',
      sourceCardId: selfSourceId,
    };
    G.turnHistory.events.push(selfEvent);
    const mySourceCard = createTestCard({ color: 'blue' });
    mySourceCard.gameCardId = selfSourceId;
    G.playerField.frontLine.push(mySourceCard);

    expect(historyCheckHandler(G, condition, myCardId, '0')).toBe(false);
  });

  it('should handle sidelinedByCardName', () => {
    const G = createTestGameState();
    const myCardId = 'my-card';
    const sourceCardId = 'source-card';
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'sidelinedByCardName',
      targetCardName: 'Hero',
    };

    const sourceCard = createTestCard({ color: 'blue' });
    sourceCard.gameCardId = sourceCardId;
    sourceCard.name = 'Hero';
    G.playerField.frontLine.push(sourceCard);

    const event: GameEvent = {
      type: 'sidelined',
      cardId: myCardId,
      playerId: '0',
      sourceCardId: sourceCardId,
    };
    G.turnHistory.events.push(event);

    // Match
    expect(historyCheckHandler(G, condition, myCardId, '0')).toBe(true);

    // Not match
    condition.targetCardName = 'Villain';
    expect(historyCheckHandler(G, condition, myCardId, '0')).toBe(false);

    // != operator mismatch
    condition.operator = '!=';
    expect(historyCheckHandler(G, condition, myCardId, '0')).toBe(true);

    // != operator match
    condition.targetCardName = 'Hero';
    expect(historyCheckHandler(G, condition, myCardId, '0')).toBe(false);
  });

  it('does not use the evaluating actor as owner for an unknown transient cause card', () => {
    const G = createTestGameState();
    G.playerTwoField.sidelined = Array.from({ length: 15 }, (_, index) =>
      createTestCard({ gameCardId: `opponent-sideline-${index}` }),
    );
    const source = createTestCard({
      gameCardId: 'transient-cause',
      name: 'Fighter SampleER',
      abilities: [
        {
          id: 'intrinsic-name',
          timing: 'continuous',
          conditions: [{ type: 'sidelineCount', operator: '>=', value: 15 }],
          nameReplacement: { name: 'SampleER, the SampleES', intrinsic: true },
          actions: [],
        },
      ],
    });
    G.resolution.push(source);
    G.turnHistory.events.push({
      type: 'sidelined',
      cardId: 'moved-card',
      playerId: '1',
      sourceCardId: source.gameCardId,
    });

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'sidelinedByCardName',
      targetCardName: 'SampleER, the SampleES',
    };
    expect(historyCheckHandler(G, condition, 'moved-card', '0')).toBe(false);
    expect(
      historyCheckHandler(
        G,
        { ...condition, targetCardName: 'Fighter SampleER' },
        'moved-card',
        '0',
      ),
    ).toBe(true);
  });

  it('should handle playedThisTurn with restrictions', () => {
    const G = createTestGameState();
    const cardId = 'card-1';
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'playedThisTurn',
      restrictions: {
        hasTriggerType: 'get',
        type: 'character',
      },
    };

    // No events
    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(false);

    // Played but not matching restrictions (wrong type)
    const event: GameEvent = {
      type: 'playedCard',
      cardId: cardId,
      playerId: '0',
      zone: 'frontLine',
      cardType: 'event',
    };
    G.turnHistory.events.push(event);
    const card = createTestCard({ color: 'blue' });
    card.gameCardId = cardId;
    card.type = 'event';
    G.playerField.frontLine.push(card);

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(false);

    // Played and matching restrictions
    card.type = 'character';
    card.abilities = [{ id: 'get', timing: 'onTrigger', triggerType: 'get', actions: [] }];
    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(true);

    // Played by opponent
    const oppEvent: GameEvent = {
      type: 'playedCard',
      cardId: 'opp-card',
      playerId: '1',
      zone: 'frontLine',
      cardType: 'character',
    };
    G.turnHistory.events = [oppEvent];
    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(false);
  });

  it('resolves the source sentinel in playedThisTurn card restrictions', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card', type: 'character' });
    G.playerField.frontLine = [source];
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId: 'source-card',
      playerId: '0',
      zone: 'frontLine',
      cardType: 'character',
    });

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'playedThisTurn',
      restrictions: { cardId: 'source' },
    };

    expect(historyCheckHandler(G, condition, 'source-card', '0')).toBe(true);
    expect(historyCheckHandler(G, condition, 'different-card', '0')).toBe(false);
  });

  it('should handle restedThisTurn', () => {
    const G = createTestGameState();
    const cardId = 'card-1';
    const condition: CardCondition = { type: 'historyCheck', value: 'restedThisTurn' };

    // No events
    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(false);

    // Rested event
    const event: GameEvent = {
      type: 'cardRested',
      cardId: cardId,
      causeCardId: 'some-other-card',
      playerId: '0',
    };
    G.turnHistory.events.push(event);
    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(true);
  });

  it('should scope playedThisTurn.from to the recorded original source zone', () => {
    const G = createTestGameState();
    const cardId = 'deck-character';
    const card = createTestCard({ gameCardId: cardId, type: 'character', color: 'blue' });
    G.playerField.frontLine.push(card);
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'playedThisTurn',
      from: 'deck',
      restrictions: { type: 'character' },
    };

    G.turnHistory.events.push({
      type: 'playedCard',
      cardId,
      playerId: '0',
      zone: 'frontLine',
      cardType: 'character',
      originalSourceZone: 'deck',
    });
    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(true);

    G.turnHistory.events[0] = {
      type: 'playedCard',
      cardId,
      playerId: '0',
      zone: 'frontLine',
      cardType: 'character',
      originalSourceZone: 'hand',
    };
    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(false);
  });

  it('counts proven hand uses and can stop before the exact source play', () => {
    const G = createTestGameState();
    const base = {
      type: 'playedCard',
      playerId: '0',
      zone: 'frontLine',
      cardType: 'character',
      originalSourceZone: 'hand',
    } as const;
    const handUse = { name: 'SampleCX SampleCY', requiredEnergy: 4 };
    G.turnHistory.events.push(
      { ...base, cardId: 'fixtureCL', provenance: { category: 'rule' } },
      { ...base, cardId: 'placed-character', handUse: false, provenance: { category: 'ability' } },
      { ...base, cardId: 'ambiguous-legacy', provenance: { category: 'ability' } },
      {
        ...base,
        cardId: 'permitted-event',
        cardType: 'event',
        handUse,
        provenance: { category: 'ability' },
      },
      { ...base, cardId: 'opponent-use', playerId: '1', handUse },
      { ...base, cardId: 'fixtureCL', originalSourceZone: 'removal', isRaid: true, handUse: false },
      { ...base, cardId: 'later-hand-use', handUse },
    );
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'playedThisTurn',
      countMode: 'handUses',
      count: 3,
      operator: '==',
    };
    expect(historyCheckHandler(G, condition, 'fixtureCL', '0')).toBe(true);
    const beforeSource = { ...condition, countMode: 'handUsesBeforeSourcePlay', count: 2 } as const;
    const context = { playerId: '0', playedCardOccurrence: 5 };
    expect(historyCheckHandler(G, beforeSource, 'fixtureCL', '0', context)).toBe(true);
    expect(historyCheckHandler(G, { ...beforeSource, count: 3 }, 'fixtureCL', '0', context)).toBe(
      false,
    );
    expect(historyCheckHandler(G, beforeSource, 'other', '0', context)).toBe(false);
    expect(historyCheckHandler(G, beforeSource, 'fixtureCL', '0')).toBe(false);
  });

  it('filters playedThisTurn by apCostPaid: 0', () => {
    const G = createTestGameState();
    const cardId = 'fixtureDJ-card';
    const card = createTestCard({ gameCardId: cardId, type: 'character', name: 'SampleDW SampleDX' });
    G.playerField.frontLine.push(card);
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'playedThisTurn',
      from: 'hand',
      apCostPaid: 0,
      restrictions: { name: 'SampleDW SampleDX' },
    };

    // Event with apCostPaid: 1 should not match
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId,
      playerId: '0',
      zone: 'frontLine',
      cardType: 'character',
      originalSourceZone: 'hand',
      apCostPaid: 1,
    });
    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(false);

    // Event with apCostPaid: 0 should match
    G.turnHistory.events[0] = {
      type: 'playedCard',
      cardId,
      playerId: '0',
      zone: 'frontLine',
      cardType: 'character',
      originalSourceZone: 'hand',
      apCostPaid: 0,
    };
    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(true);
  });

  it('filters playedThisTurn by recorded play provenance when a cause is specified', () => {
    const G = createTestGameState();
    const cardId = 'fixtureDJ-card';
    G.playerField.frontLine.push(createTestCard({ gameCardId: cardId }));
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'playedThisTurn',
      from: 'hand',
      apCostPaid: 0,
    };
    const event = {
      type: 'playedCard',
      cardId,
      playerId: '0',
      zone: 'frontLine',
      cardType: 'character',
      originalSourceZone: 'hand',
      apCostPaid: 0,
    } as const;
    G.turnHistory.events.push({ ...event, provenance: { category: 'ability' } });

    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(true);
    expect(historyCheckHandler(G, { ...condition, cause: 'rule' }, cardId, '0')).toBe(false);

    G.turnHistory.events.push({ ...event, isRaid: true, provenance: { category: 'rule' } });
    expect(historyCheckHandler(G, { ...condition, cause: 'rule' }, cardId, '0')).toBe(true);
  });

  it('filters playedThisTurn by apCostPaid: 1 and treats undefined as 1', () => {
    const G = createTestGameState();
    const cardId = 'fixtureDJ-card';
    const card = createTestCard({ gameCardId: cardId, type: 'character', name: 'SampleDW SampleDX' });
    G.playerField.frontLine.push(card);
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'playedThisTurn',
      from: 'hand',
      apCostPaid: 1,
      restrictions: { name: 'SampleDW SampleDX' },
    };

    // Event with apCostPaid: 0 should not match
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId,
      playerId: '0',
      zone: 'frontLine',
      cardType: 'character',
      originalSourceZone: 'hand',
      apCostPaid: 0,
    });
    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(false);

    // Event with undefined apCostPaid should default to 1 and match
    G.turnHistory.events[0] = {
      type: 'playedCard',
      cardId,
      playerId: '0',
      zone: 'frontLine',
      cardType: 'character',
      originalSourceZone: 'hand',
    };
    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(true);
  });

  it('supports anti-loop pattern: count: 0, operator ==, apCostPaid: 0, excludeSource: true', () => {
    const G = createTestGameState();
    const fixtureDJ1 = createTestCard({
      gameCardId: 'fixtureDJ-1',
      type: 'character',
      name: 'SampleDW SampleDX',
    });
    const fixtureDJ2 = createTestCard({
      gameCardId: 'fixtureDJ-2',
      type: 'character',
      name: 'SampleDW SampleDX',
    });
    G.playerField.frontLine.push(fixtureDJ1, fixtureDJ2);

    const antiLoopCondition: CardCondition = {
      type: 'historyCheck',
      value: 'playedThisTurn',
      from: 'hand',
      apCostPaid: 0,
      count: 0,
      operator: '==',
      restrictions: {
        name: 'SampleDW SampleDX',
        excludeSource: true,
      },
    };

    // No plays yet -> count is 0 -> true (ability retains effect)
    expect(historyCheckHandler(G, antiLoopCondition, fixtureDJ2.gameCardId, '0')).toBe(true);

    // fixtureDJ2 itself was played for 0 AP -> excluded by excludeSource -> still count 0 -> true
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId: fixtureDJ2.gameCardId,
      playerId: '0',
      zone: 'frontLine',
      cardType: 'character',
      originalSourceZone: 'hand',
      apCostPaid: 0,
    });
    expect(historyCheckHandler(G, antiLoopCondition, fixtureDJ2.gameCardId, '0')).toBe(true);

    // Another fixtureDJ (fixtureDJ1) was played for 0 AP -> NOT excluded -> count is 1 -> false (ability loses effect!)
    G.turnHistory.events.push({
      type: 'playedCard',
      cardId: fixtureDJ1.gameCardId,
      playerId: '0',
      zone: 'frontLine',
      cardType: 'character',
      originalSourceZone: 'hand',
      apCostPaid: 0,
    });
    expect(historyCheckHandler(G, antiLoopCondition, fixtureDJ2.gameCardId, '0')).toBe(false);
  });

  it('should scope restedThisTurn by ability provenance and recorded source owner', () => {
    const G = createTestGameState();
    const cardId = 'rested-card';
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'restedThisTurn',
      cause: 'ability',
      sourceOwner: 'self',
    };

    G.turnHistory.events.push({
      type: 'cardRested',
      cardId,
      causeCardId: 'source',
      playerId: '0',
      reason: 'ability',
      zoneChangeCause: {
        category: 'ability',
        sourceCardId: 'source',
        sourcePlayerId: '0',
        sourceAbilityId: 'source-ability',
      },
    });
    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(true);

    G.turnHistory.events[0] = {
      type: 'cardRested',
      cardId,
      causeCardId: 'source',
      playerId: '0',
      reason: 'ability',
      zoneChangeCause: {
        category: 'ability',
        sourcePlayerId: '1',
      },
    };
    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(false);

    G.turnHistory.events[0] = {
      type: 'cardRested',
      cardId,
      causeCardId: 'source',
      playerId: '0',
      reason: 'cost',
      zoneChangeCause: {
        category: 'cost',
        sourcePlayerId: '0',
        sourceAbilityId: 'source-ability',
      },
    };
    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(true);

    G.turnHistory.events[0] = {
      type: 'cardRested',
      cardId,
      causeCardId: 'source',
      playerId: '0',
      reason: 'battle',
      zoneChangeCause: { category: 'battle', sourcePlayerId: '0' },
    };
    expect(historyCheckHandler(G, condition, cardId, '0')).toBe(false);
  });

  it('should handle paidApCostThisTurn for matching player character abilities', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ color: 'purple' });
    sourceCard.gameCardId = 'source-character';
    sourceCard.type = 'character';
    G.playerField.frontLine.push(sourceCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'paidApCostThisTurn',
      restrictions: { type: 'character' },
    };

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(false);

    G.turnHistory.events.push({
      type: 'paidAbilityAp',
      cardId: 'source-character',
      playerId: '0',
      amount: 1,
      phase: 'main',
      paymentSource: 'abilityCost',
    });

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(true);
  });

  it('should reject paidApCostThisTurn for opponent payments or non-matching restrictions', () => {
    const G = createTestGameState();
    const eventSource = createTestCard({ color: 'purple' });
    eventSource.gameCardId = 'event-source';
    eventSource.type = 'event';
    G.playerField.sidelined.push(eventSource);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'paidApCostThisTurn',
      restrictions: { type: 'character' },
    };

    G.turnHistory.events.push({
      type: 'paidAbilityAp',
      cardId: 'event-source',
      playerId: '0',
      amount: 1,
      phase: 'main',
      paymentSource: 'abilityCost',
    });
    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(false);

    G.turnHistory.events = [
      {
        type: 'paidAbilityAp',
        cardId: 'event-source',
        playerId: '1',
        amount: 1,
        phase: 'main',
        paymentSource: 'abilityCost',
      },
    ];
    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(false);
  });

  it('should handle paidApCostThisTurn scoped to ability cost payments', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ color: 'purple' });
    sourceCard.gameCardId = 'source-character';
    sourceCard.type = 'character';
    G.playerField.frontLine.push(sourceCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'paidApCostThisTurn',
      paymentSource: 'abilityCost',
    };

    G.turnHistory.events.push({
      type: 'paidAbilityAp',
      cardId: 'source-character',
      playerId: '0',
      amount: 1,
      phase: 'main',
      paymentSource: 'playCost',
    });
    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(false);

    G.turnHistory.events.push({
      type: 'paidAbilityAp',
      cardId: 'source-character',
      playerId: '0',
      amount: 1,
      phase: 'main',
      paymentSource: 'abilityCost',
    });
    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(true);
  });

  it('should handle paidApCostThisTurn scoped to attack phase', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ color: 'purple' });
    sourceCard.gameCardId = 'source-character';
    sourceCard.type = 'character';
    G.playerField.frontLine.push(sourceCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'paidApCostThisTurn',
      phase: 'attack',
    };

    G.turnHistory.events.push({
      type: 'paidAbilityAp',
      cardId: 'source-character',
      playerId: '0',
      amount: 1,
      phase: 'main',
      paymentSource: 'abilityCost',
    });
    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(false);

    G.turnHistory.events.push({
      type: 'paidAbilityAp',
      cardId: 'source-character',
      playerId: '0',
      amount: 1,
      phase: 'attack',
      paymentSource: 'abilityCost',
      timing: 'onAttack',
    });
    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(true);
  });

  it('should preserve unscoped paidApCostThisTurn across phases', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ color: 'purple' });
    sourceCard.gameCardId = 'source-character';
    G.playerField.frontLine.push(sourceCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'paidApCostThisTurn',
    };

    G.turnHistory.events.push({
      type: 'paidAbilityAp',
      cardId: 'source-character',
      playerId: '0',
      amount: 1,
      phase: 'main',
      paymentSource: 'playCost',
    });

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(true);
  });

  it('should handle abilityActivatedThisTurn with source, timing, and original cost filters', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ color: 'yellow' });
    sourceCard.gameCardId = 'source-character';
    G.playerField.frontLine.push(sourceCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'abilityActivatedThisTurn',
      source: 'self',
      timing: 'activateMain',
      originalCostIncludes: { ap: 1 },
    };

    expect(historyCheckHandler(G, condition, 'source-character', '0')).toBe(false);

    G.turnHistory.events.push({
      type: 'abilityActivated',
      abilityId: 'copied-main',
      playerId: '0',
      timing: 'activateMain',
      sourceCardId: 'source-character',
      originalCost: { ap: 1 },
    });

    expect(historyCheckHandler(G, condition, 'source-character', '0')).toBe(true);
  });

  it('should reject abilityActivatedThisTurn without matching source, player, timing, or cost text', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ color: 'yellow' });
    sourceCard.gameCardId = 'source-character';
    G.playerField.frontLine.push(sourceCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'abilityActivatedThisTurn',
      source: 'self',
      timing: 'activateMain',
      originalCostIncludes: { ap: 1 },
    };

    G.turnHistory.events.push(
      {
        type: 'abilityActivated',
        abilityId: 'other-source-main',
        playerId: '0',
        timing: 'activateMain',
        sourceCardId: 'other-character',
        originalCost: { ap: 1 },
      },
      {
        type: 'abilityActivated',
        abilityId: 'opponent-main',
        playerId: '1',
        timing: 'activateMain',
        sourceCardId: 'source-character',
        originalCost: { ap: 1 },
      },
      {
        type: 'abilityActivated',
        abilityId: 'trigger-with-ap',
        playerId: '0',
        timing: 'onTrigger',
        sourceCardId: 'source-character',
        originalCost: { ap: 1 },
      },
      {
        type: 'abilityActivated',
        abilityId: 'main-without-ap',
        playerId: '0',
        timing: 'activateMain',
        sourceCardId: 'source-character',
        originalCost: { placeFromHandToSideline: true },
      },
    );

    expect(historyCheckHandler(G, condition, 'source-character', '0')).toBe(false);
  });

  it('should handle performedExtraDrawThisTurn for the matching player', () => {
    const G = createTestGameState();
    const condition: CardCondition = { type: 'historyCheck', value: 'performedExtraDrawThisTurn' };

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(false);

    G.turnHistory.events.push({
      type: 'extraDraw',
      playerId: '0',
      paidAp: true,
    });

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(true);
    expect(historyCheckHandler(G, condition, 'sourceId', '1')).toBe(false);
  });

  it('should handle triggerAbilityActivatedThisTurn when no trigger ability has activated', () => {
    const G = createTestGameState();
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'triggerAbilityActivatedThisTurn',
    };

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(false);
  });

  it('scopes triggerAbilityActivatedThisTurn to self, opponent, or either player', () => {
    const G = createTestGameState();
    G.turnHistory.events.push({
      type: 'abilityActivated',
      abilityId: 'own-trigger',
      playerId: '0',
      timing: 'onTrigger',
      sourceCardId: 'own-card',
    });

    const self: CardCondition = {
      type: 'historyCheck',
      value: 'triggerAbilityActivatedThisTurn',
      targetField: 'self',
    };
    const opponent: CardCondition = {
      type: 'historyCheck',
      value: 'triggerAbilityActivatedThisTurn',
      targetField: 'opponent',
    };
    const any: CardCondition = {
      type: 'historyCheck',
      value: 'triggerAbilityActivatedThisTurn',
      targetField: 'any',
    };
    const omittedTargetField: CardCondition = {
      type: 'historyCheck',
      value: 'triggerAbilityActivatedThisTurn',
    };

    expect(historyCheckHandler(G, self, 'sourceId', '0')).toBe(true);
    expect(historyCheckHandler(G, self, 'sourceId', '1')).toBe(false);
    expect(historyCheckHandler(G, opponent, 'sourceId', '0')).toBe(false);
    expect(historyCheckHandler(G, opponent, 'sourceId', '1')).toBe(true);
    expect(historyCheckHandler(G, any, 'sourceId', '0')).toBe(true);
    expect(historyCheckHandler(G, omittedTargetField, 'sourceId', '0')).toBe(true);
    expect(historyCheckHandler(G, omittedTargetField, 'sourceId', '1')).toBe(true);
  });

  it('applies trigger activation count operators after player scoping', () => {
    const G = createTestGameState();
    G.turnHistory.events.push(
      {
        type: 'abilityActivated',
        abilityId: 'own-trigger',
        playerId: '0',
        timing: 'onTrigger',
        sourceCardId: 'own-card',
      },
      {
        type: 'abilityActivated',
        abilityId: 'opponent-trigger-one',
        playerId: '1',
        timing: 'onTrigger',
        sourceCardId: 'opponent-card-one',
      },
      {
        type: 'abilityActivated',
        abilityId: 'opponent-trigger-two',
        playerId: '1',
        timing: 'onTrigger',
        sourceCardId: 'opponent-card-two',
      },
    );

    const scopedConditions: Array<[ConditionBranch<'historyCheck'>, boolean]> = [
      [
        {
          type: 'historyCheck',
          value: 'triggerAbilityActivatedThisTurn',
          targetField: 'self',
          operator: '==',
          count: 1,
        },
        true,
      ],
      [
        {
          type: 'historyCheck',
          value: 'triggerAbilityActivatedThisTurn',
          targetField: 'self',
          operator: '<',
          count: 2,
        },
        true,
      ],
      [
        {
          type: 'historyCheck',
          value: 'triggerAbilityActivatedThisTurn',
          targetField: 'opponent',
          operator: '>=',
          count: 2,
        },
        true,
      ],
      [
        {
          type: 'historyCheck',
          value: 'triggerAbilityActivatedThisTurn',
          targetField: 'opponent',
          operator: '>',
          count: 2,
        },
        false,
      ],
      [
        {
          type: 'historyCheck',
          value: 'triggerAbilityActivatedThisTurn',
          targetField: 'opponent',
          operator: '!=',
          count: 2,
        },
        false,
      ],
      [
        {
          type: 'historyCheck',
          value: 'triggerAbilityActivatedThisTurn',
          targetField: 'any',
          operator: '<=',
          count: 3,
        },
        true,
      ],
    ];

    for (const [condition, expected] of scopedConditions) {
      expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(expected);
    }
  });

  it('should reject non-trigger activations for triggerAbilityActivatedThisTurn', () => {
    const G = createTestGameState();
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'triggerAbilityActivatedThisTurn',
    };

    G.turnHistory.events.push({
      type: 'abilityActivated',
      abilityId: 'activate-main',
      playerId: '0',
      timing: 'activateMain',
      sourceCardId: 'source-card',
    });

    expect(historyCheckHandler(G, condition, 'sourceId', '0')).toBe(false);
  });

  it('matches cardId source against the exact moved instance', () => {
    const G = createTestGameState();
    G.playerField.frontLine.push(
      createTestCard({ gameCardId: 'moved-copy', cardNumber: 'MHA/1-095' }),
      createTestCard({ gameCardId: 'stationary-copy', cardNumber: 'MHA/1-095' }),
    );
    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'moved-copy',
      playerId: '0',
      from: 'energyLine',
      to: 'frontLine',
      phase: 'main',
    });
    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      from: 'energyLine',
      to: 'frontLine',
      restrictions: { cardId: 'source' },
    };

    expect(historyCheckHandler(G, condition, 'moved-copy', '0')).toBe(true);
    expect(historyCheckHandler(G, condition, 'stationary-copy', '0')).toBe(false);
  });

  it('should match movedToZoneThisTurn by zones, ability cause, and self source owner', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ color: 'purple' });
    sourceCard.gameCardId = 'source-card';
    G.playerField.frontLine.push(sourceCard);

    const movedCard = createTestCard({ color: 'purple' });
    movedCard.gameCardId = 'moved-card';
    G.playerField.sidelined.push(movedCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      from: 'hand',
      to: 'sidelined',
      cause: 'ability',
      sourceOwner: 'self',
    };

    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'moved-card',
      playerId: '0',
      from: 'hand',
      to: 'sidelined',
      phase: 'main',
      zoneChangeCause: {
        category: 'ability',
        sourceCardId: 'source-card',
      },
    });

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(true);
    expect(historyCheckHandler(G, condition, 'listener', '1')).toBe(false);
  });

  it('counts only successful batches of line movement by a matching ability owner', () => {
    const G = createTestGameState();
    const ownMove: Extract<GameEvent, { type: 'movedToZone' }> = {
      type: 'movedToZone',
      cardId: 'moved-card',
      playerId: '0',
      from: 'frontLine',
      to: 'energyLine',
      phase: 'main',
      zoneChangeCause: {
        category: 'ability',
        sourcePlayerId: '0',
        movementBatchId: 'swap',
      },
    };
    const condition = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      cause: 'ability',
      sourceOwner: 'self',
      countMode: 'occurrences',
      operator: '==',
      count: 1,
    } as const;
    G.turnHistory.events.push(
      ownMove,
      { ...ownMove, cardId: 'second-card', from: 'energyLine', to: 'frontLine' },
      {
        ...ownMove,
        zoneChangeCause: { category: 'ability', sourcePlayerId: '1', movementBatchId: 'opponent' },
      },
      {
        ...ownMove,
        zoneChangeCause: { category: 'rule', sourcePlayerId: '0', movementBatchId: 'rule' },
      },
      {
        ...ownMove,
        zoneChangeCause: {
          category: 'cost',
          kind: 'paidCost',
          sourcePlayerId: '0',
          movementBatchId: 'cost',
        },
      },
      {
        ...ownMove,
        from: 'hand',
        zoneChangeCause: { category: 'ability', sourcePlayerId: '0', movementBatchId: 'play' },
      },
      {
        ...ownMove,
        from: 'energyLine',
        zoneChangeCause: { category: 'ability', sourcePlayerId: '0', movementBatchId: 'same-line' },
      },
      { ...ownMove, zoneChangeCause: { category: 'ability', sourcePlayerId: '0' } },
    );
    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(true);
    expect(historyCheckHandler(G, { ...condition, count: 2 }, 'listener', '0')).toBe(false);
  });

  it.each([
    ['raid-activation', false],
    ['raidActivation', false],
    ['raid-active', false],
    ['move-self', true],
  ] as const)('distinguishes the Raid procedure from a printed on-play move (%s)', (id, counts) => {
    const G = createTestGameState();
    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'source',
      playerId: '0',
      from: 'energyLine',
      to: 'frontLine',
      phase: 'main',
      zoneChangeCause: {
        category: 'ability',
        timing: 'onPlayed',
        sourceAbilityId: 'card-onPlayed-' + id + '-instance',
        sourceCardId: 'source',
        sourcePlayerId: '0',
        movementBatchId: 'advance',
      },
    });
    const check = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      countMode: 'occurrences',
      cause: 'ability',
      count: 1,
    } as const;
    expect(historyCheckHandler(G, check, 'listener', '0')).toBe(counts);
  });

  it('matches movement history without recursively applying target protection', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ gameCardId: 'listener', name: 'Source' });
    G.playerField.frontLine = [sourceCard];
    const movedCard = createTestCard({
      gameCardId: 'moved-card',
      abilities: [
        {
          id: 'history-target-protection',
          timing: 'continuous',
          passive: true,
          actions: [],
          protection: [
            {
              sources: ['character'],
              sourceOwner: 'self',
              sourceRestrictions: { name: 'Source' },
              actions: ['all'],
              enforcement: { mode: 'block' },
            },
          ],
        },
      ],
    });
    G.playerField.sidelined = [movedCard];

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      from: 'hand',
      to: 'sidelined',
      restrictions: { name: 'Test Card' },
    };
    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'moved-card',
      playerId: '0',
      from: 'hand',
      to: 'sidelined',
      phase: 'main',
      zoneChangeCause: { category: 'ability', sourceCardId: 'listener' },
    });

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(true);
  });

  it('should match movedToZoneThisTurn with cause: ability when moved as an ability cost', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ color: 'purple' });
    sourceCard.gameCardId = 'source-card';
    G.playerField.frontLine.push(sourceCard);

    const movedCard = createTestCard({ color: 'purple' });
    movedCard.gameCardId = 'moved-card';
    G.playerField.sidelined.push(movedCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      from: 'hand',
      to: 'sidelined',
      cause: 'ability',
      sourceOwner: 'self',
    };

    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'moved-card',
      playerId: '0',
      from: 'hand',
      to: 'sidelined',
      phase: 'main',
      zoneChangeCause: {
        category: 'cost',
        kind: 'paidCost',
        sourceCardId: 'source-card',
      },
    });

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(true);
  });

  it('filters movement history by phase when requested and preserves unfiltered matches', () => {
    const G = createTestGameState();
    G.turnHistory.events.push(
      {
        type: 'movedToZone',
        cardId: 'moved-card',
        playerId: '0',
        from: 'frontLine',
        to: 'hand',
        phase: 'attack',
      },
      {
        type: 'movedToZone',
        cardId: 'moved-card',
        playerId: '0',
        from: 'frontLine',
        to: 'hand',
        phase: 'main',
      },
    );

    const attack: ConditionBranch<'historyCheck'> = {
      type: 'historyCheck' as const,
      value: 'movedToZoneThisTurn',
      from: 'frontLine' as const,
      to: 'hand' as const,
      phase: 'attack' as const,
    };
    const main = { ...attack, phase: 'main' as const };
    const unfiltered = { ...attack, phase: undefined };

    expect(historyCheckHandler(G, attack, 'listener', '0')).toBe(true);
    expect(historyCheckHandler(G, main, 'listener', '0')).toBe(true);
    expect(historyCheckHandler(G, unfiltered, 'listener', '0')).toBe(true);
  });

  it('does not satisfy an explicit phase filter when an event has no phase', () => {
    const G = createTestGameState();
    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'moved-card',
      playerId: '0',
      from: 'frontLine',
      to: 'hand',
      // Legacy test fixtures may omit phase at runtime.
      phase: undefined as never,
    });

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      from: 'frontLine',
      to: 'hand',
      phase: 'attack',
    };
    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(false);
  });

  it('should match movedToZoneThisTurn sourceRestrictions against the movement source card', () => {
    const G = createTestGameState();
    const eventSource = createTestCard({ color: 'red' });
    eventSource.gameCardId = 'event-source';
    eventSource.type = 'event';
    G.playerField.sidelined.push(eventSource);

    const fixtureCDSource = createTestCard({ color: 'red' });
    fixtureCDSource.gameCardId = 'fixtureCD-source';
    fixtureCDSource.name = 'SampleCP SampleCQ';
    G.playerField.frontLine.push(fixtureCDSource);

    const unrelatedSource = createTestCard({ color: 'red' });
    unrelatedSource.gameCardId = 'unrelated-source';
    unrelatedSource.name = 'Junior Scout';
    unrelatedSource.type = 'character';
    G.playerField.frontLine.push(unrelatedSource);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      from: 'hand',
      to: 'sidelined',
      cause: 'ability',
      sourceOwner: 'self',
      sourceRestrictions: {
        anyOf: [{ type: 'event' }, { name: 'SampleCP SampleCQ' }],
      },
      count: 2,
      operator: '==',
    };

    G.turnHistory.events.push(
      {
        type: 'movedToZone',
        cardId: 'event-moved-card',
        playerId: '0',
        from: 'hand',
        to: 'sidelined',
        phase: 'main',
        zoneChangeCause: {
          category: 'ability',
          sourceCardId: 'event-source',
        },
      },
      {
        type: 'movedToZone',
        cardId: 'fixtureCD-moved-card',
        playerId: '0',
        from: 'hand',
        to: 'sidelined',
        phase: 'main',
        zoneChangeCause: {
          category: 'ability',
          sourceCardId: 'fixtureCD-source',
        },
      },
      {
        type: 'movedToZone',
        cardId: 'unrelated-moved-card',
        playerId: '0',
        from: 'hand',
        to: 'sidelined',
        phase: 'main',
        zoneChangeCause: {
          category: 'ability',
          sourceCardId: 'unrelated-source',
        },
      },
      {
        type: 'movedToZone',
        cardId: 'missing-source-card',
        playerId: '0',
        from: 'hand',
        to: 'sidelined',
        phase: 'main',
        zoneChangeCause: {
          category: 'ability',
        },
      },
    );

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(true);
  });

  it('should reject movedToZoneThisTurn when sourceRestrictions do not match the movement source', () => {
    const G = createTestGameState();
    const unrelatedSource = createTestCard({ color: 'red' });
    unrelatedSource.gameCardId = 'unrelated-source';
    unrelatedSource.name = 'Junior Scout';
    unrelatedSource.type = 'character';
    G.playerField.frontLine.push(unrelatedSource);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      from: 'hand',
      to: 'sidelined',
      cause: 'ability',
      sourceOwner: 'self',
      sourceRestrictions: {
        anyOf: [{ type: 'event' }, { name: 'SampleCP SampleCQ' }],
      },
    };

    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'moved-card',
      playerId: '0',
      from: 'hand',
      to: 'sidelined',
      phase: 'main',
      zoneChangeCause: {
        category: 'ability',
        sourceCardId: 'unrelated-source',
      },
    });

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(false);
  });

  it('should reject movedToZoneThisTurn events with wrong cause, source owner, or zones', () => {
    const G = createTestGameState();
    const opponentSource = createTestCard({ color: 'purple' });
    opponentSource.gameCardId = 'opponent-source';
    G.playerTwoField.frontLine.push(opponentSource);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      from: 'sidelined',
      to: 'hand',
      cause: 'ability',
      sourceOwner: 'self',
    };

    G.turnHistory.events.push(
      {
        type: 'movedToZone',
        cardId: 'wrong-zone',
        playerId: '0',
        from: 'hand',
        to: 'sidelined',
        phase: 'main',
        zoneChangeCause: {
          category: 'ability',
          sourceCardId: 'opponent-source',
        },
      },
      {
        type: 'movedToZone',
        cardId: 'wrong-cause',
        playerId: '0',
        from: 'sidelined',
        to: 'hand',
        phase: 'main',
        zoneChangeCause: {
          category: 'cost',
          sourceCardId: 'opponent-source',
        },
      },
      {
        type: 'movedToZone',
        cardId: 'wrong-owner',
        playerId: '0',
        from: 'sidelined',
        to: 'hand',
        phase: 'main',
        zoneChangeCause: {
          category: 'ability',
          sourceCardId: 'opponent-source',
        },
      },
    );

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(false);
  });

  it('should match movedToZoneThisTurn for opponent moved cards when targetField is opponent', () => {
    const G = createTestGameState();
    const opponentMovedCard = createTestCard({ color: 'yellow' });
    opponentMovedCard.gameCardId = 'opponent-moved-card';
    opponentMovedCard.type = 'character';
    G.playerTwoField.sidelined.push(opponentMovedCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      from: 'frontLine',
      to: 'sidelined',
      targetField: 'opponent',
      restrictions: { type: 'character' },
    };

    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'opponent-moved-card',
      playerId: '1',
      from: 'frontLine',
      to: 'sidelined',
      phase: 'main',
    });

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(true);
    expect(historyCheckHandler(G, condition, 'listener', '1')).toBe(false);
  });

  it('should reject movedToZoneThisTurn opponent checks for self moves, wrong source zone, or wrong card type', () => {
    const G = createTestGameState();
    const ownMovedCard = createTestCard({ color: 'yellow' });
    ownMovedCard.gameCardId = 'own-moved-card';
    ownMovedCard.type = 'character';
    G.playerField.sidelined.push(ownMovedCard);

    const opponentEnergyCard = createTestCard({ color: 'yellow' });
    opponentEnergyCard.gameCardId = 'opponent-energy-card';
    opponentEnergyCard.type = 'character';
    G.playerTwoField.sidelined.push(opponentEnergyCard);

    const opponentEventCard = createTestCard({ color: 'yellow' });
    opponentEventCard.gameCardId = 'opponent-event-card';
    opponentEventCard.type = 'event';
    G.playerTwoField.sidelined.push(opponentEventCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      from: 'frontLine',
      to: 'sidelined',
      targetField: 'opponent',
      restrictions: { type: 'character' },
    };

    G.turnHistory.events.push(
      {
        type: 'movedToZone',
        cardId: 'own-moved-card',
        playerId: '0',
        from: 'frontLine',
        to: 'sidelined',
        phase: 'main',
      },
      {
        type: 'movedToZone',
        cardId: 'opponent-energy-card',
        playerId: '1',
        from: 'energyLine',
        to: 'sidelined',
        phase: 'main',
      },
      {
        type: 'movedToZone',
        cardId: 'opponent-event-card',
        playerId: '1',
        from: 'frontLine',
        to: 'sidelined',
        phase: 'main',
      },
    );

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(false);
  });

  it('should match movedToZoneThisTurn for either player when targetField is any', () => {
    const G = createTestGameState();
    const opponentMovedCard = createTestCard({ color: 'yellow' });
    opponentMovedCard.gameCardId = 'opponent-any-card';
    G.playerTwoField.sidelined.push(opponentMovedCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedToZoneThisTurn',
      from: 'frontLine',
      to: 'sidelined',
      targetField: 'any',
    };

    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'opponent-any-card',
      playerId: '1',
      from: 'frontLine',
      to: 'sidelined',
      phase: 'main',
    });

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(true);
  });

  it('should handle movedOutsideMovementPhaseThisTurn for source line movement outside movement phase', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ color: 'blue' });
    sourceCard.gameCardId = 'moved-card';
    G.playerField.frontLine.push(sourceCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedOutsideMovementPhaseThisTurn',
    };

    expect(historyCheckHandler(G, condition, 'moved-card', '0')).toBe(false);

    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'moved-card',
      playerId: '0',
      from: 'energyLine',
      to: 'frontLine',
      phase: 'main',
    });

    expect(historyCheckHandler(G, condition, 'moved-card', '0')).toBe(true);
    expect(historyCheckHandler(G, condition, 'moved-card', '1')).toBe(false);
    expect(historyCheckHandler(G, condition, 'other-card', '0')).toBe(false);
  });

  it('should use movedOutsideMovementPhaseThisTurn restrictions to match an allied moved card', () => {
    const G = createTestGameState();
    const listener = createTestCard({ color: 'blue' });
    listener.gameCardId = 'listener';
    G.playerField.energyLine.push(listener);

    const movedCharacter = createTestCard({ color: 'blue' });
    movedCharacter.gameCardId = 'moved-character';
    movedCharacter.type = 'character';
    G.playerField.frontLine.push(movedCharacter);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedOutsideMovementPhaseThisTurn',
      restrictions: {
        type: 'character',
        targetField: 'self',
      },
    };

    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'moved-character',
      playerId: '0',
      from: 'energyLine',
      to: 'frontLine',
      phase: 'main',
    });

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(true);
    expect(historyCheckHandler(G, condition, 'listener', '1')).toBe(false);
  });

  it('should reject movedOutsideMovementPhaseThisTurn restricted events when the moved card does not match', () => {
    const G = createTestGameState();
    const listener = createTestCard({ color: 'blue' });
    listener.gameCardId = 'listener';
    G.playerField.energyLine.push(listener);

    const movedEvent = createTestCard({ color: 'blue' });
    movedEvent.gameCardId = 'moved-event';
    movedEvent.type = 'event';
    G.playerField.sidelined.push(movedEvent);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedOutsideMovementPhaseThisTurn',
      restrictions: {
        type: 'character',
        targetField: 'self',
      },
    };

    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'moved-event',
      playerId: '0',
      from: 'energyLine',
      to: 'frontLine',
      phase: 'main',
    });

    expect(historyCheckHandler(G, condition, 'listener', '0')).toBe(false);
  });

  it('should reject movedOutsideMovementPhaseThisTurn during movement phase or non-line moves', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ color: 'blue' });
    sourceCard.gameCardId = 'moved-card';
    G.playerField.frontLine.push(sourceCard);

    const condition: CardCondition = {
      type: 'historyCheck',
      value: 'movedOutsideMovementPhaseThisTurn',
    };

    G.turnHistory.events.push(
      {
        type: 'movedToZone',
        cardId: 'moved-card',
        playerId: '0',
        from: 'frontLine',
        to: 'energyLine',
        phase: 'movement',
      },
      {
        type: 'movedToZone',
        cardId: 'moved-card',
        playerId: '0',
        from: 'hand',
        to: 'frontLine',
        phase: 'main',
      },
    );

    expect(historyCheckHandler(G, condition, 'moved-card', '0')).toBe(false);
  });

  describe('revealedThisTurn / revealedFromDeckThisTurn', () => {
    it('matches printed Raid metadata after the revealed card leaves the deck', () => {
      const G = createTestGameState();
      G.turnHistory.events.push({
        type: 'reveal',
        cardId: 'departed-raid',
        playerId: '0',
        from: 'deck',
        to: 'hand',
        cardSnapshot: {
          cardNumber: 'KMR-1-002',
          name: 'Printed Raider',
          raidMetadata: 'printed',
          baseRequiredEnergy: 3,
          apCost: 1,
          type: 'character',
          color: 'yellow',
          raidTargetRestrictions: [{ anyOf: [{ name: 'Base' }] }],
          printedRaid: { name: 'raid', value: 1 },
        },
      });

      const condition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        to: 'hand',
        restrictions: { hasRaid: true },
      };

      expect(historyCheckHandler(G, condition, 'source-card', '0')).toBe(true);
      expect(
        historyCheckHandler(
          G,
          { ...condition, restrictions: { excludeRaid: true } },
          'source-card',
          '0',
        ),
      ).toBe(false);
    });

    it('should match revealedThisTurn using cardSnapshot for energyMin >= 5', () => {
      const G = createTestGameState();

      G.turnHistory.events.push({
        type: 'reveal',
        cardId: 'revealed-card-1',
        playerId: '0',
        from: 'deck',
        to: 'deck',
        cardSnapshot: {
          cardNumber: 'MMM-2-001',
          name: 'SampleBN',
          baseBp: 4000,
          effectiveBp: 4000,
          baseRequiredEnergy: 5,
          effectiveRequiredEnergy: 5,
          apCost: 1,
          type: 'character',
          color: 'green',
        },
      });

      const condition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        restrictions: {
          energyMin: 5,
        },
      };

      expect(historyCheckHandler(G, condition, 'source-card', '0')).toBe(true);
    });

    it('should reject revealedThisTurn if cardSnapshot energy is below energyMin', () => {
      const G = createTestGameState();

      G.turnHistory.events.push({
        type: 'reveal',
        cardId: 'revealed-card-low',
        playerId: '0',
        from: 'deck',
        to: 'deck',
        cardSnapshot: {
          cardNumber: 'MMM-2-002',
          name: 'SampleCX',
          baseBp: 2000,
          effectiveBp: 2000,
          baseRequiredEnergy: 3,
          effectiveRequiredEnergy: 3,
          apCost: 1,
          type: 'character',
          color: 'green',
        },
      });

      const condition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        restrictions: {
          energyMin: 5,
        },
      };

      expect(historyCheckHandler(G, condition, 'source-card', '0')).toBe(false);
    });

    it('should support revealedFromDeckThisTurn without explicit from field', () => {
      const G = createTestGameState();

      G.turnHistory.events.push({
        type: 'reveal',
        cardId: 'revealed-card-2',
        playerId: '0',
        from: 'deck',
        cardSnapshot: {
          cardNumber: 'MMM-2-003',
          name: 'SampleEE',
          baseBp: 3500,
          effectiveBp: 3500,
          baseRequiredEnergy: 5,
          effectiveRequiredEnergy: 5,
          apCost: 1,
          type: 'character',
          color: 'green',
        },
      });

      const condition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedFromDeckThisTurn',
        restrictions: {
          energyMin: 5,
        },
      };

      expect(historyCheckHandler(G, condition, 'source-card', '0')).toBe(true);
    });

    it('should reject revealedThisTurn if card was revealed from hand but condition specifies from deck', () => {
      const G = createTestGameState();

      G.turnHistory.events.push({
        type: 'reveal',
        cardId: 'revealed-hand-card',
        playerId: '0',
        from: 'hand',
        cardSnapshot: {
          cardNumber: 'MMM-2-004',
          name: 'SampleCR',
          baseBp: 4000,
          effectiveBp: 4000,
          baseRequiredEnergy: 5,
          effectiveRequiredEnergy: 5,
          apCost: 1,
          type: 'character',
          color: 'green',
        },
      });

      const condition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        restrictions: {
          energyMin: 5,
        },
      };

      expect(historyCheckHandler(G, condition, 'source-card', '0')).toBe(false);
    });

    it('should support filtering by destination to zone', () => {
      const G = createTestGameState();

      G.turnHistory.events.push({
        type: 'reveal',
        cardId: 'revealed-card-sidelined',
        playerId: '0',
        from: 'deck',
        to: 'sidelined',
        cardSnapshot: {
          cardNumber: 'MMM-2-005',
          name: 'SampleDB',
          baseBp: 4000,
          effectiveBp: 4000,
          baseRequiredEnergy: 5,
          effectiveRequiredEnergy: 5,
          apCost: 1,
          type: 'character',
          color: 'green',
        },
      });

      const deckDestinationCondition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        to: 'deck',
      };
      const sidelinedDestinationCondition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        to: 'sidelined',
      };

      expect(historyCheckHandler(G, deckDestinationCondition, 'source-card', '0')).toBe(false);
      expect(historyCheckHandler(G, sidelinedDestinationCondition, 'source-card', '0')).toBe(true);
    });

    it('should filter revealedThisTurn by targetField player', () => {
      const G = createTestGameState();

      G.turnHistory.events.push({
        type: 'reveal',
        cardId: 'opp-revealed-card',
        playerId: '1',
        from: 'deck',
        cardSnapshot: {
          cardNumber: 'MMM-2-006',
          name: 'SampleDL',
          baseBp: 4000,
          effectiveBp: 4000,
          baseRequiredEnergy: 5,
          effectiveRequiredEnergy: 5,
          apCost: 1,
          type: 'character',
          color: 'green',
        },
      });

      const selfCondition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        restrictions: { energyMin: 5 },
      };
      const oppCondition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        targetField: 'opponent',
        restrictions: { energyMin: 5 },
      };
      const anyCondition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        targetField: 'any',
        restrictions: { energyMin: 5 },
      };

      expect(historyCheckHandler(G, selfCondition, 'source-card', '0')).toBe(false);
      expect(historyCheckHandler(G, oppCondition, 'source-card', '0')).toBe(true);
      expect(historyCheckHandler(G, anyCondition, 'source-card', '0')).toBe(true);
    });

    it('should support BP restrictions using cardSnapshot baseBp and effectiveBp', () => {
      const G = createTestGameState();

      G.turnHistory.events.push({
        type: 'reveal',
        cardId: 'bp-card',
        playerId: '0',
        from: 'deck',
        cardSnapshot: {
          cardNumber: 'MMM-2-007',
          name: 'SampleCU',
          baseBp: 3000,
          effectiveBp: 4500,
          baseRequiredEnergy: 5,
          effectiveRequiredEnergy: 5,
          apCost: 1,
          type: 'character',
          color: 'green',
        },
      });

      const highEffectiveBpCondition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        restrictions: { bpMin: 4000 },
      };
      const baseBpMinCondition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        restrictions: { baseBpMin: 4000 },
      };
      const tooHighBpCondition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        restrictions: { bpMin: 5000 },
      };

      expect(historyCheckHandler(G, highEffectiveBpCondition, 'source-card', '0')).toBe(true);
      expect(historyCheckHandler(G, baseBpMinCondition, 'source-card', '0')).toBe(false);
      expect(historyCheckHandler(G, tooHighBpCondition, 'source-card', '0')).toBe(false);
    });

    it('should fall back to findCardById if cardSnapshot is absent', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'fallback-card',
        requiredEnergy: 6,
      });
      G.playerField.deck.push(card);

      G.turnHistory.events.push({
        type: 'reveal',
        cardId: 'fallback-card',
        playerId: '0',
        from: 'deck',
      });

      const condition: CardCondition = {
        type: 'historyCheck',
        value: 'revealedThisTurn',
        from: 'deck',
        restrictions: { energyMin: 5 },
      };

      expect(historyCheckHandler(G, condition, 'source-card', '0')).toBe(true);
    });
  });
});

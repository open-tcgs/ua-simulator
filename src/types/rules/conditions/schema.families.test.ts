import { describe, expect, it } from 'vitest';
import { CardAbilitySchema } from '../../actions';
import { ConditionTypeSchema } from './type';
import { CardConditionSchema } from './index';

describe('CardCondition family schemas', () => {
  it('preserves exact deck window keys when comparing reveals', () => {
    const condition = {
      type: 'revealedEnergyComparison',
      lookId: ' mine ',
      otherLookId: ' theirs ',
      operator: '>=',
    };
    expect(CardConditionSchema.parse(condition)).toEqual(condition);
  });

  it('accepts only a positive threshold for own Character damage to the opponent', () => {
    const condition = {
      type: 'historyCheck',
      value: 'characterDealtDamage',
      sourceOwner: 'self',
      targetField: 'opponent',
      count: 2,
    };
    expect(CardConditionSchema.parse(condition)).toEqual(condition);
    for (const invalid of [
      { sourceOwner: 'opponent' },
      { targetField: 'self' },
      { targetField: 'any' },
      { count: 0 },
      { count: 1.5 },
      { operator: '==' },
      { restrictions: { excludeSource: true } },
    ]) {
      expect(CardConditionSchema.safeParse({ ...condition, ...invalid }).success).toBe(false);
    }
  });

  it('closes the prior own battle-loss match to side and source identity', () => {
    const condition = { type: 'historyCheck', value: 'lostBattleThisTurn' };
    expect(CardConditionSchema.parse(condition)).toEqual(condition);
    const otherOwnLoss = {
      ...condition,
      targetField: 'self',
      restrictions: { excludeSource: true },
    };
    expect(CardConditionSchema.parse(otherOwnLoss)).toEqual(otherOwnLoss);
    for (const unsupported of [
      { targetField: 'opponent' },
      { targetField: 'any' },
      { count: 1 },
      { phase: 'attack' },
      { restrictions: { zones: ['frontLine'] } },
      { restrictions: { name: 'SampleCE SampleCF' } },
    ]) {
      expect(CardConditionSchema.safeParse({ ...condition, ...unsupported }).success).toBe(false);
    }
  });

  it('accepts direct Raid base affinity alongside the numeric criteria', () => {
    const type = 'directRaidBaseRestriction';
    for (const restrictions of [
      { affinity: 'Sea' },
      { energyMin: 4 },
      { bpMin: 4000 },
      { affinity: 'Air', energyMin: 4, bpMin: 4000 },
    ]) {
      expect(CardConditionSchema.parse({ type, restrictions })).toEqual({ type, restrictions });
    }
    for (const restrictions of [
      {},
      { affinity: '' },
      { affinity: ' ' },
      { affinity: 1 },
      { affinity: 'Sea', affinityOtherThan: 'Land' },
    ]) {
      expect(CardConditionSchema.safeParse({ type, restrictions }).success).toBe(false);
    }
  });

  it('retains the otherLine destination comparison in authored conditions', () => {
    const destination = { type: 'zoneCheck', checkProperty: 'destinationZone', value: 'otherLine' };
    expect(CardConditionSchema.parse(destination)).toEqual(destination);
  });

  it('closes completed Raid history to phase and captured identity fields', () => {
    expect(
      CardConditionSchema.safeParse({
        type: 'historyCheck',
        value: 'completedRaidThisTurn',
        phase: 'attack',
        targetField: 'self',
        apCostPaid: 0,
        sourceRestrictions: { name: 'UPGRADED MODE', type: 'character', excludeSource: true },
        count: 1,
        operator: '>=',
      }).success,
    ).toBe(true);
    for (const apCostPaid of [-1, 0.5]) {
      expect(
        CardConditionSchema.safeParse({
          type: 'historyCheck',
          value: 'completedRaidThisTurn',
          apCostPaid,
        }).success,
      ).toBe(false);
    }
    for (const field of ['from', 'to', 'cause', 'restrictions']) {
      expect(
        CardConditionSchema.safeParse({
          type: 'historyCheck',
          value: 'completedRaidThisTurn',
          [field]: field === 'restrictions' ? { isRaided: true } : 'frontLine',
        }).success,
      ).toBe(false);
    }
    expect(
      CardConditionSchema.safeParse({
        type: 'historyCheck',
        value: 'completedRaidThisTurn',
        targetField: 'opponent',
      }).success,
    ).toBe(false);
    for (const sourceRestrictions of [
      { anyOf: [{ name: 'UPGRADED MODE' }] },
      { name: 'UPGRADED MODE', uniqueProperty: 'name' },
    ]) {
      expect(
        CardConditionSchema.safeParse({
          type: 'historyCheck',
          value: 'completedRaidThisTurn',
          sourceRestrictions,
        }).success,
      ).toBe(false);
    }
  });

  it('accepts supported attackedThisTurn identity matching and rejects unsupported fields', () => {
    expect(
      CardConditionSchema.safeParse({
        type: 'historyCheck',
        value: 'attackedThisTurn',
        targetField: 'self',
        targetCardName: 'SampleDR',
        from: 'energyLine',
        count: 1,
        operator: '>=',
        restrictions: { excludeSource: true, anyOf: [{ name: 'SampleDR' }, { type: 'character', uniqueProperty: 'name' }] },
      }).success,
    ).toBe(true);
    expect(
      CardConditionSchema.safeParse({
        type: 'historyCheck',
        value: 'attackedThisTurn',
        restrictions: { bpMin: 5000 },
      }).success,
    ).toBe(false);
    expect(
      CardConditionSchema.safeParse({
        type: 'historyCheck',
        value: 'attackedThisTurn',
        from: 'sidelined',
      }).success,
    ).toBe(false);
    expect(
      CardConditionSchema.safeParse({
        type: 'historyCheck',
        value: 'attackedThisTurn',
        to: 'energyLine',
      }).success,
    ).toBe(false);
  });

  it('covers every condition type with canonical examples for the conditions[] contract', () => {
    const canonicalExamples = {
      sidelineCount: { type: 'sidelineCount', operator: '>=', value: 1 },
      cardExists: { type: 'cardExists', restrictions: { name: 'Archer' } },
      allCardsMatch: {
        type: 'allCardsMatch',
        zones: ['frontLine'],
        restrictions: { type: 'character' },
      },
      historyCheck: { type: 'historyCheck', value: 'playedThisTurn' },
      zoneCheck: { type: 'zoneCheck', value: 'frontLine' },
      attackCount: { type: 'attackCount', operator: '>=', value: 1 },
      attackResult: { type: 'attackResult', value: 'win' },
      battleResult: { type: 'battleResult', value: 'win' },
      attackWasBlocked: { type: 'attackWasBlocked' },
      inBattle: { type: 'inBattle' },
      combatPairMatch: {
        type: 'combatPairMatch',
        attacker: 'source',
        blockerChosenBySourceThisTurn: true,
      },
      isRaided: { type: 'isRaided' },
      directRaidBaseRestriction: {
        type: 'directRaidBaseRestriction',
        restrictions: { energyMin: 4 },
      },
      directReturnedRaidBaseRestriction: {
        type: 'directReturnedRaidBaseRestriction',
        restrictions: { energyMax: 2, zones: ['sidelined'] },
      },
      removalCount: {
        type: 'removalCount',
        operator: '>=',
        value: 1,
        restrictions: { affinity: 'Squad Alpha' },
        distinctBy: 'name',
      },
      restCheck: { type: 'restCheck' },
      isSource: { type: 'isSource' },
      isNotSource: { type: 'isNotSource' },
      cardsUnderCount: { type: 'cardsUnderCount', operator: '>=', value: 1 },
      aggregateCount: {
        type: 'aggregateCount',
        operator: '>=',
        value: 2,
        sources: [
          {
            source: 'fieldCount',
            targetField: 'self',
            zones: ['frontLine', 'energyLine'],
            restrictions: { affinity: 'Spirit Beast' },
          },
          {
            source: 'underCardAggregate',
            targetField: 'self',
            parentZones: ['frontLine'],
            parentRestrictions: { type: 'character' },
            underCardRestrictions: { visibility: 'hidden' },
          },
        ],
      },
      lifeCount: { type: 'lifeCount', operator: '>=', value: 1 },
      zoneCount: {
        type: 'zoneCount',
        operator: '>=',
        value: 1,
        zones: ['life'],
        fields: ['self', 'opponent'],
      },
      energyCheck: { type: 'energyCheck', operator: '>=', value: 1 },
      triggerReason: { type: 'triggerReason', value: 'any' },
      zoneChangeCause: { type: 'zoneChangeCause', value: { category: 'battle' } },
      handCount: { type: 'handCount', operator: '>=', value: 1 },
      causeRestriction: { type: 'causeRestriction', causeRestriction: { name: 'Alpha' } },
      bpMin: { type: 'bpMin', operator: '>=', value: 1000 },
      never: { type: 'never' },
      always: { type: 'always' },
      lastMovedCardMatch: {
        type: 'lastMovedCardMatch',
        baseRequiredEnergyMin: 6,
        restrictions: { name: 'Alpha' },
      },
      lineMovementEvent: { type: 'lineMovementEvent', targetField: 'self', phase: 'attack' },
      savedResultCardMatch: {
        type: 'savedResultCardMatch',
        resultKey: 'revealed-under-card',
        restrictions: { affinity: 'SampleClan' },
      },
      savedResultCount: {
        type: 'savedResultCount',
        resultKey: 'chosen-cards',
        operator: '>=',
        value: 2,
        restrictions: { type: 'character' },
      },
      revealedEnergyComparison: {
        type: 'revealedEnergyComparison',
        lookId: 'mine',
        otherLookId: 'theirs',
        operator: '>=',
      },
      revealedEnergyPattern: {
        type: 'revealedEnergyPattern',
        lookId: 'show',
        count: 3,
        patterns: ['allEqual', 'consecutive'],
      },
      savedResultEnergySum: {
        type: 'savedResultEnergySum',
        resultKey: 'discarded-cards',
        operator: '>=',
        value: 15,
      },
      savedResultZoneAggregateCount: {
        type: 'savedResultZoneAggregateCount',
        resultKey: 'revealed-hand',
        operator: '>=',
        value: 3,
        zones: ['frontLine', 'energyLine'],
        targetField: 'self',
        mode: 'distinct',
        distinctBy: 'name',
        restrictions: { affinity: 'Specified Slot' },
      },
      savedScalarComparison: {
        type: 'savedScalarComparison',
        resultKey: 'selected-required-energy',
        operator: '==',
      },
      accumulatedValueCheck: {
        type: 'accumulatedValueCheck',
        property: 'energySum',
        operator: '>=',
        value: 1,
      },
      triggeringCardMatch: { type: 'triggeringCardMatch', restrictions: { name: 'Alpha' } },
      triggeringCardIsSource: { type: 'triggeringCardIsSource' },
      fieldComparison: { type: 'fieldComparison', operator: '>=', value: 'power' },
      duringYourTurn: { type: 'duringYourTurn' },
      duringOpponentsTurn: { type: 'duringOpponentsTurn' },
      onlyTurnPlayed: { type: 'onlyTurnPlayed' },
      anyOf: { type: 'anyOf', conditions: [{ type: 'always' }] },
      triggerPhase: { type: 'triggerPhase', value: 'main' },
      revealEvent: { type: 'revealEvent', from: 'hand', sourceOwner: 'self' },
      underCardMovementEvent: {
        type: 'underCardMovementEvent',
        to: 'hand',
        previousVisibility: 'private',
      },
    } satisfies Record<(typeof ConditionTypeSchema.options)[number], unknown>;

    for (const conditionType of ConditionTypeSchema.options) {
      const condition = canonicalExamples[conditionType];
      expect(() => CardConditionSchema.parse(condition)).not.toThrow();
      expect(() => CardConditionSchema.parse(condition)).not.toThrow();
    }
  });

  it('accepts representative per-family conditions', () => {
    const conditions = [
      { type: 'sidelineCount', operator: '>=', value: 2 },
      { type: 'cardExists', restrictions: { name: 'Archer' } },
      { type: 'historyCheck', value: 'playedThisTurn' },
      { type: 'battleResult', value: 'win' },
      { type: 'isSource' },
      { type: 'duringYourTurn' },
      { type: 'always' },
    ] as const;

    for (const condition of conditions) {
      expect(() => CardConditionSchema.parse(condition)).not.toThrow();
    }
  });

  it('accepts canonical branch shapes for numeric threshold families', () => {
    const result = CardConditionSchema.safeParse({
      type: 'sidelineCount',
      operator: '>=',
      value: 2,
      targetField: 'opponent',
    });

    expect(result.success).toBe(true);
  });

  it('preserves aggregate count source fields and rejects ambiguous under-card restrictions', () => {
    const parsed = CardConditionSchema.safeParse({
      type: 'aggregateCount',
      operator: '>=',
      value: 2,
      sources: [
        {
          source: 'underCardAggregate',
          targetField: 'self',
          parentZones: ['frontLine', 'energyLine'],
          parentRestrictions: { type: 'character' },
          underCardRestrictions: { visibility: 'hidden' },
        },
      ],
    });
    const ambiguous = CardConditionSchema.safeParse({
      type: 'aggregateCount',
      operator: '>=',
      value: 2,
      sources: [
        {
          source: 'underCardAggregate',
          targetField: 'self',
          parentZones: ['frontLine'],
          underCardRestrictions: { visibility: 'hidden', zones: ['under'] },
        },
      ],
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.type).toBe('aggregateCount');
    if (parsed.data.type !== 'aggregateCount') return;
    expect(parsed.data.sources[0]).toMatchObject({
      parentZones: ['frontLine', 'energyLine'],
      parentRestrictions: { type: 'character' },
      underCardRestrictions: { visibility: 'hidden' },
    });
    expect(ambiguous.success).toBe(false);
  });

  it('accepts isRaided with a movement previous-state selector', () => {
    const result = CardConditionSchema.safeParse({
      type: 'isRaided',
      checkProperty: 'triggeringCardPreviousState',
    });

    expect(result.success).toBe(true);
  });

  it('accepts cardsUnderCount with a movement previous-state selector', () => {
    const result = CardConditionSchema.safeParse({
      type: 'cardsUnderCount',
      checkProperty: 'triggeringCardPreviousState',
      operator: '>=',
      value: 1,
      restrictions: { visibility: 'hidden' },
    });

    expect(result.success).toBe(true);
  });

  it('accepts canonical causeRestriction and requires causeRestriction payload', () => {
    const pass = CardConditionSchema.safeParse({
      type: 'causeRestriction',
      causeRestriction: { name: 'Alpha' },
    });
    const fail = CardConditionSchema.safeParse({
      type: 'causeRestriction',
    });

    expect(pass.success).toBe(true);
    expect(fail.success).toBe(false);
  });

  it('does not allow legacy aliases inside canonical branch parsing', () => {
    const legacyTargetFieldAlias = CardConditionSchema.safeParse({
      type: 'cardExists',
      targetCardName: 'Unit-01',
      checkOpponentField: true,
    });
    const legacyRestrictionAlias = CardConditionSchema.safeParse({
      type: 'cardExists',
      restrictions: { isNotSource: true },
    });

    expect(legacyTargetFieldAlias.success).toBe(false);
    expect(legacyRestrictionAlias.success).toBe(false);
  });

  it('does not allow legacy aliases inside flat schema parsing either', () => {
    const legacyTargetFieldAlias = CardConditionSchema.safeParse({
      type: 'cardExists',
      targetCardName: 'Unit-01',
      checkOpponentField: true,
    });
    const legacyRestrictionAlias = CardConditionSchema.safeParse({
      type: 'cardExists',
      restrictions: { isNotSource: true },
    });

    expect(legacyTargetFieldAlias.success).toBe(false);
    expect(legacyRestrictionAlias.success).toBe(false);
  });

  it('accepts ability payloads that use canonical conditions arrays', () => {
    const result = CardAbilitySchema.safeParse({
      id: 'ability-conditions-array',
      timing: 'onPlayed',
      conditions: [{ type: 'always' }],
      actions: [],
    });

    expect(result.success).toBe(true);
  });
});

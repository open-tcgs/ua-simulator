import { describe, expect, it } from 'vitest';
import {
  CanonicalEffectActionSchema,
  CardAbilitySchema,
  EffectActionSchema,
  GrantedAbilityValueSchema,
} from './schemas';
import {
  CANONICAL_ACTION_TYPES,
  DECK_ACTION_TYPES,
  DRAW_ACTION_TYPES,
  META_ACTION_TYPES,
  MOVEMENT_ACTION_TYPES,
  PLAY_ACTION_TYPES,
  TARGETING_ACTION_TYPES,
  type CanonicalEffectAction,
} from './families';

const canonicalSamples: CanonicalEffectAction[] = [
  { type: 'chooseTarget', target: 'choice', restrictions: { zones: ['frontLine'] } },
  { type: 'draw', count: 1 },
  { type: 'draw', count: 1, drawChoice: { min: 0, max: 1, label: 'opponentMayDraw' } },
  { type: 'sideline', target: 'self' },
  {
    type: 'sideline',
    target: 'choice',
    saveResultAs: 'zohakuten-sidelined',
    targetGroups: [
      { minCount: 0, maxCount: 1, restrictions: { name: 'SampleAA', zones: ['frontLine'] } },
      { minCount: 0, maxCount: 1, restrictions: { name: 'SampleEW', zones: ['energyLine'] } },
    ],
  },
  {
    type: 'chooseTarget',
    target: 'choice',
    resultKey: 'hantengu-selected',
    targetGroups: [
      { minCount: 0, maxCount: 1, restrictions: { name: 'SampleAA', zones: ['sidelined'] } },
      { minCount: 0, maxCount: 1, restrictions: { name: 'SampleEW', zones: ['sidelined'] } },
    ],
  },
  { type: 'playCard', target: 'choice', zones: ['hand'] },
  { type: 'playCard', target: 'savedResult', resultKey: 'chosen-card' },
  {
    type: 'playCard',
    target: 'savedResult',
    resultKey: 'chosen-card',
    minSelection: 0,
    maxSelection: 2,
  },
  { type: 'switchState', target: 'self', state: 'active' },
  { type: 'modifyBP', target: 'self', amount: 1000 },
  { type: 'modifyFrontLineLimit', amount: -1 },
  { type: 'gainKeyword', target: 'self', keyword: 'impact' },
  {
    type: 'removeKeyword',
    target: 'opponentAll',
    keyword: 'nullifyImpact',
    duration: 'turn',
    restrictions: {
      type: 'character',
      zones: ['frontLine', 'energyLine'],
      targetField: 'opponent',
    },
  },
  { type: 'moveToZone', target: 'self', destinationZone: 'hand' },
  { type: 'moveToZone', target: 'savedResult', resultKey: 'chosen-card', destinationZone: 'hand' },
  {
    type: 'moveToZone',
    target: 'savedResultRemainder',
    resultKey: 'chosen-card',
    destinationZone: 'hand',
  },
  {
    type: 'lineMove',
    target: 'choice',
    mode: 'moveOrSwap',
    restrictions: {
      targetField: 'self',
      zones: ['frontLine', 'energyLine'],
      type: 'character',
      minSelection: 0,
    },
  },
  { type: 'gainEnergyGeneration', target: 'self', amount: 1 },
  { type: 'replacementEffect', effectType: 'drawRedirect' },
  { type: 'replacementEffect', effectType: 'drawRedirect', duration: 'turn' },
  { type: 'replacementEffect', effectType: 'battleLossToRemoval' },
  { type: 'replacementEffect', effectType: 'battleLossToHand' },
  {
    type: 'replacementEffect',
    effectType: 'raidTopSidelineInstead',
    directRaidBaseRestrictions: { energyMin: 4 },
    departureCauses: ['battle', 'opponentAbility'],
    replacementRestrictions: { zones: ['hand'], minSelection: 1, maxSelection: 1 },
  },
  { type: 'replacementEffect', effectType: 'raidTopReturnToHandInstead' },
  { type: 'replacementEffect', effectType: 'underCardSidelineInstead' },
  {
    type: 'replacementEffect',
    effectType: 'underCardSidelineInstead',
    destinationZone: 'sidelined',
  },
  {
    type: 'playCard',
    target: 'directReturnedRaidBase',
    playState: 'resting',
    zones: ['sidelined'],
    restrictions: { zones: ['sidelined'], energyMax: 2 },
  },
  { type: 'suppressAbilities', target: 'self', suppressedTimings: ['duringYourTurn'] },
  { type: 'restandAp', count: 1 },
  { type: 'triggerAbility', target: 'self', abilityTiming: 'onPlayed' },
  { type: 'swap', target: 'self' },
  {
    type: 'gainAbility',
    target: 'self',
    grantedAbility: {
      id: 'granted-test',
      timing: 'onPlayed',
      actions: [{ type: 'draw', count: 1 }],
    },
  },
  {
    type: 'reduceRequiredEnergy',
    target: 'self',
    dynamicCount: {
      source: 'zoneAggregate',
      zone: 'field',
      baseValue: 0,
      perCount: 1,
      restrictions: { affinity: 'Pure Titan' },
    },
  },
  { type: 'raid' },
  {
    type: 'reducePlayCost',
    reduction: { ap: 1 },
    restrictions: { color: ['purple'] },
  },
  {
    type: 'moveToZone',
    sourceZone: 'under',
    count: 'all',
    target: 'lastChosen',
    destinationZone: 'sidelined',
  },
  { type: 'searchZone', count: 1, restrictions: { zones: ['sidelined'] }, destinationZone: 'hand' },
  { type: 'placeFromDeck', count: 1, destinationZone: 'under' },
  { type: 'deRaid', target: 'self', destinationZone: 'sidelined' },
  { type: 'dealDamage', count: 1 },
  {
    type: 'reveal',
    sourceZone: 'under',
    target: 'choice',
    parentRestrictions: { cardId: 'source' },
    restrictions: { visibility: 'hidden', maxSelection: 1 },
  },
  {
    type: 'forceBlockPair',
    targetGroups: [
      { count: 1, restrictions: { targetField: 'opponent', zones: ['frontLine'] } },
      { count: 1, restrictions: { targetField: 'self', zones: ['frontLine'] } },
    ],
  },
  {
    type: 'preventBlocking',
    target: 'choice',
    duration: 'turn',
    blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
  },
  { type: 'reveal', count: 1, sourceZone: 'deck', isPublic: true },
  {
    type: 'grantTargetingProtection',
    target: 'self',
    protections: [{ actions: ['all'], sourceOwner: 'opponent', enforcement: { mode: 'block' } }],
  },
  { type: 'generateEnergyFromFrontLine', target: 'self', duration: 'turn' },
  { type: 'preventHandPlay', duration: 'turn' },
  { type: 'setPlayEntryState', state: 'active', duration: 'turn', uses: 1, affinity: 'Group' },
  {
    type: 'createStateChangeRestriction',
    target: 'lastChosen',
    restrictionKind: 'preventAutomaticReady',
    fromState: 'resting',
    toState: 'active',
    duringPhases: ['start', 'end'],
    duration: 'whileSourceOnField',
  },
  { type: 'modifyEnergyGenerationMultiplier', multiplier: 2, duration: 'turn' },
];

const invalidSamples: Array<{ type: CanonicalEffectAction['type']; payload: unknown }> = [
  {
    type: 'chooseTarget',
    payload: { type: 'chooseTarget', target: 'choice', destinationZone: 'hand' },
  },
  { type: 'draw', payload: { type: 'draw', keyword: 'impact' } },
  { type: 'draw', payload: { type: 'draw', count: 1, resultKey: 'chosen-card' } },
  { type: 'draw', payload: { type: 'draw', count: 1, drawChoice: {} } },
  { type: 'draw', payload: { type: 'draw', count: 1, drawChoice: { min: -1 } } },
  { type: 'draw', payload: { type: 'draw', count: 1, drawChoice: { min: 2, max: 1 } } },
  {
    type: 'draw',
    payload: { type: 'draw', count: 1, drawChoice: { min: 0, player: 'targetPlayer' } },
  },
  { type: 'sideline', payload: { type: 'sideline', target: 'self', state: 'active' } },
  {
    type: 'sideline',
    payload: { type: 'sideline', target: 'self', resultKey: 'bad-producer-key' },
  },
  {
    type: 'sideline',
    payload: {
      type: 'sideline',
      target: 'choice',
      targetGroups: [{ restrictions: { name: 'SampleAA' } }],
    },
  },
  {
    type: 'sideline',
    payload: {
      type: 'sideline',
      target: 'choice',
      targetGroups: [{ count: 1, maxCount: 1, restrictions: { name: 'SampleAA' } }],
    },
  },
  {
    type: 'sideline',
    payload: {
      type: 'sideline',
      target: 'choice',
      targetGroups: [{ minCount: 2, maxCount: 1, restrictions: { name: 'SampleAA' } }],
    },
  },
  { type: 'playCard', payload: { type: 'playCard', target: 'choice', zones: ['hand'], amount: 1 } },
  {
    type: 'switchState',
    payload: { type: 'switchState', target: 'self', state: 'active', amount: 1 },
  },
  {
    type: 'modifyBP',
    payload: { type: 'modifyBP', target: 'self', amount: 1000, state: 'active' },
  },
  {
    type: 'modifyFrontLineLimit',
    payload: { type: 'modifyFrontLineLimit', amount: -1, target: 'self' },
  },
  {
    type: 'gainKeyword',
    payload: { type: 'gainKeyword', target: 'self', keyword: 'impact', amount: 1 },
  },
  {
    type: 'moveToZone',
    payload: { type: 'moveToZone', target: 'self', destinationZone: 'hand', state: 'active' },
  },
  {
    type: 'lineMove',
    payload: { type: 'lineMove', target: 'choice', mode: 'moveOrSwap', destinationZone: 'hand' },
  },
  { type: 'lineMove', payload: { type: 'lineMove', target: 'choice', mode: 'swapOnly' } },
  {
    type: 'gainEnergyGeneration',
    payload: { type: 'gainEnergyGeneration', target: 'self', amount: 1, keyword: 'impact' },
  },
  {
    type: 'replacementEffect',
    payload: { type: 'replacementEffect', effectType: 'sacrificeInstead', amount: 1 },
  },
  {
    type: 'replacementEffect',
    payload: { type: 'replacementEffect', effectType: 'alsoTreatedAs' },
  },
  {
    type: 'replacementEffect',
    payload: { type: 'replacementEffect', effectType: 'drawRedirect', duration: 'permanent' },
  },
  {
    type: 'replacementEffect',
    payload: { type: 'replacementEffect', effectType: 'drawRedirect', oneShot: true },
  },
  {
    type: 'suppressAbilities',
    payload: {
      type: 'suppressAbilities',
      target: 'self',
      suppressedTimings: ['duringYourTurn'],
      keyword: 'impact',
    },
  },
  { type: 'restandAp', payload: { type: 'restandAp', count: 1, target: 'self' } },
  {
    type: 'triggerAbility',
    payload: { type: 'triggerAbility', abilityTiming: 'onPlayed', state: 'active' },
  },
  { type: 'swap', payload: { type: 'swap', target: 'self', state: 'active' } },
  {
    type: 'gainAbility',
    payload: {
      type: 'gainAbility',
      target: 'self',
      grantedAbility: { id: 'g', timing: 'onPlayed', actions: [] },
      amount: 1,
    },
  },
  {
    type: 'reduceRequiredEnergy',
    payload: { type: 'reduceRequiredEnergy', amount: 1, keyword: 'impact' },
  },
  { type: 'raid', payload: { type: 'raid', target: 'opponent' } },
  { type: 'raid', payload: { type: 'raid', source: 'self' } },
  {
    type: 'reducePlayCost',
    payload: {
      type: 'reducePlayCost',
      reduction: { ap: 1 },
      restrictions: { color: ['purple'] },
      state: 'active',
    },
  },
  {
    type: 'moveToZone',
    payload: {
      type: 'moveToZone',
      sourceZone: 'under',
      target: 'self',
      count: 1,
      destinationZone: 'sidelined',
      amount: 1,
    },
  },
  {
    type: 'searchZone',
    payload: { type: 'searchZone', destinationZone: 'hand', count: 1, state: 'active' },
  },
  {
    type: 'placeFromDeck',
    payload: { type: 'placeFromDeck', destinationZone: 'under', target: 'self' },
  },
  {
    type: 'deRaid',
    payload: { type: 'deRaid', target: 'self', destinationZone: 'sidelined', amount: 1 },
  },
  { type: 'dealDamage', payload: { type: 'dealDamage', target: 'opponent', count: 1 } },
  { type: 'dealDamage', payload: { type: 'dealDamage', amount: 1 } },
  {
    type: 'reveal',
    payload: {
      type: 'reveal',
      sourceZone: 'under',
      target: 'choice',
      parentRestrictions: { cardId: 'source' },
      resultKey: 'chosen-card',
    },
  },
  { type: 'reveal', payload: { type: 'reveal', count: 1, sourceZone: 'deck', amount: 1 } },
  {
    type: 'grantTargetingProtection',
    payload: {
      type: 'grantTargetingProtection',
      target: 'self',
      protections: [{ actions: ['all'], enforcement: { mode: 'block' } }],
      amount: 1,
    },
  },
  {
    type: 'generateEnergyFromFrontLine',
    payload: { type: 'generateEnergyFromFrontLine', target: 'self', state: 'active' },
  },
  {
    type: 'setPlayEntryState',
    payload: {
      type: 'setPlayEntryState',
      state: 'active',
      uses: 2,
      duration: 'turn',
      affinity: 'Group',
    },
  },
  { type: 'preventHandPlay', payload: { type: 'preventHandPlay', target: 'self' } },
  {
    type: 'preventBlocking',
    payload: {
      type: 'preventBlocking',
      target: 'choice',
      duration: 'permanent',
      blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
    },
  },
  {
    type: 'preventBlocking',
    payload: {
      type: 'preventBlocking',
      target: 'choice',
      duration: 'untilStartOfNextTurn',
      blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
    },
  },
  {
    type: 'createStateChangeRestriction',
    payload: { type: 'createStateChangeRestriction', target: 'lastChosen', duration: 'turn' },
  },
];

describe('effect action families', () => {
  it('accepts both promoted and detached deRaid result capture', () => {
    expect(
      EffectActionSchema.safeParse({
        type: 'deRaid',
        target: 'self',
        destinationZone: 'hand',
        saveResultAs: 'restored-base',
      }).success,
    ).toBe(true);
    expect(
      EffectActionSchema.safeParse({
        type: 'deRaid',
        target: 'self',
        destinationZone: 'hand',
        detachBase: true,
        saveResultAs: 'restored-base',
      }).success,
    ).toBe(true);
  });

  it('cover every canonical action type exactly once', () => {
    const familyValues = [
      ...TARGETING_ACTION_TYPES,
      ...MOVEMENT_ACTION_TYPES,
      ...DECK_ACTION_TYPES,
      ...PLAY_ACTION_TYPES,
      ...DRAW_ACTION_TYPES,
      ...META_ACTION_TYPES,
    ];

    expect(new Set(familyValues).size).toBe(familyValues.length);
    expect([...familyValues].sort()).toEqual([...CANONICAL_ACTION_TYPES].sort());
  });
});

describe('CanonicalEffectActionSchema', () => {
  it('allows borrowing only When Attacking and When Played from a chosen allied character', () => {
    const borrow = {
      type: 'triggerAbility',
      abilityTiming: 'onAttack',
      asSource: true,
      target: 'choice',
      restrictions: {
        targetField: 'self',
        zones: ['energyLine', 'frontLine'],
        type: 'character',
        maxSelection: 1,
        minSelection: 0,
      },
    };
    expect(CanonicalEffectActionSchema.parse(borrow)).toEqual(borrow);
    expect(CanonicalEffectActionSchema.parse({ ...borrow, abilityTiming: 'onPlayed' })).toEqual({
      ...borrow,
      abilityTiming: 'onPlayed',
    });
    for (const invalid of [
      { ...borrow, abilityTiming: 'activateMain' },
      { ...borrow, abilityId: 'one-ability' },
      { ...borrow, target: 'self' },
      { ...borrow, isInteractive: false },
      { ...borrow, restrictions: { ...borrow.restrictions, targetField: 'opponent' } },
      { ...borrow, restrictions: { ...borrow.restrictions, zones: ['hand'] } },
      { ...borrow, restrictions: { ...borrow.restrictions, maxSelection: 2 } },
    ]) {
      expect(CanonicalEffectActionSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('round-trips a typed hand-play restriction and accepts its legacy blanket form', () => {
    const blanket = { type: 'preventHandPlay', duration: 'turn' };
    expect(CanonicalEffectActionSchema.parse(blanket)).toEqual(blanket);
    const eventOnly = { ...blanket, cardType: 'event' };
    expect(EffectActionSchema.parse(eventOnly)).toEqual(eventOnly);
    expect(EffectActionSchema.safeParse({ ...blanket, cardType: 'spell' }).success).toBe(false);
  });
  it.each(canonicalSamples)('accepts canonical %s actions', (action) => {
    expect(CanonicalEffectActionSchema.parse(action)).toEqual(action);
  });

  it.each(invalidSamples)('rejects invalid property combinations for $type', ({ payload }) => {
    expect(CanonicalEffectActionSchema.safeParse(payload).success).toBe(false);
  });

  it('rejects unsupported replacement effect types through the public action schema', () => {
    expect(
      EffectActionSchema.safeParse({
        type: 'replacementEffect',
        effectType: 'alsoTreatedAs',
      }).success,
    ).toBe(false);
  });

  it('accepts battle-loss removal replacement effects through the public action schema', () => {
    expect(
      EffectActionSchema.safeParse({
        type: 'replacementEffect',
        effectType: 'battleLossToRemoval',
      }).success,
    ).toBe(true);
  });

  it('accepts battle-loss hand replacement effects through the public action schema', () => {
    expect(
      EffectActionSchema.safeParse({
        type: 'replacementEffect',
        effectType: 'battleLossToHand',
      }).success,
    ).toBe(true);
  });

  it('accepts the fixed top-only sideline replacement without payment fields', () => {
    const topOnly = { type: 'replacementEffect', effectType: 'sidelineRaidTopInstead' };
    expect(EffectActionSchema.safeParse(topOnly).success).toBe(true);
    expect(EffectActionSchema.safeParse({ ...topOnly, destinationZone: 'removal' }).success).toBe(
      false,
    );
    expect(
      EffectActionSchema.safeParse({
        ...topOnly,
        replacementRestrictions: { zones: ['hand'], minSelection: 1, maxSelection: 1 },
      }).success,
    ).toBe(false);
  });

  it('requires the complete fixed contract for raid-top sideline replacement', () => {
    const complete = {
      type: 'replacementEffect',
      effectType: 'raidTopSidelineInstead',
      directRaidBaseRestrictions: { energyMin: 4 },
      departureCauses: ['battle', 'opponentAbility'],
      replacementRestrictions: { zones: ['hand'], minSelection: 1, maxSelection: 1 },
    };
    expect(EffectActionSchema.safeParse(complete).success).toBe(true);
    const invalidRawActions = [
      { ...complete, departureCauses: [] },
      { ...complete, departureCauses: ['battle', 'battle'] },
      {
        ...complete,
        replacementRestrictions: { zones: ['frontLine'], minSelection: 1, maxSelection: 1 },
      },
      {
        ...complete,
        replacementRestrictions: { zones: ['hand'], minSelection: 0, maxSelection: 1 },
      },
      {
        ...complete,
        replacementRestrictions: { zones: ['hand'], minSelection: 1, maxSelection: 2 },
      },
      {
        ...complete,
        replacementRestrictions: { zones: ['hand', 'frontLine'], minSelection: 1, maxSelection: 1 },
      },
      {
        ...complete,
        replacementRestrictions: {
          zones: ['hand'],
          minSelection: 1,
          maxSelection: 1,
          type: 'character',
        },
      },
      { ...complete, destinationZone: 'removal' },
      { ...complete, conditions: [] },
      {
        type: 'replacementEffect',
        effectType: 'sidelineHandCardInstead',
        directRaidBaseRestrictions: { energyMin: 4 },
      },
    ];
    invalidRawActions.forEach((rawAction) => {
      expect(EffectActionSchema.safeParse(rawAction).success).toBe(false);
    });
  });

  it('keeps the mandatory Raid-top return replacement source-scoped and fieldless', () => {
    const complete = { type: 'replacementEffect', effectType: 'raidTopReturnToHandInstead' };
    expect(EffectActionSchema.safeParse(complete).success).toBe(true);
    for (const invalid of [
      { ...complete, duration: 'turn' },
      { ...complete, replacementRestrictions: { zones: ['hand'] } },
      { ...complete, destinationZone: 'hand' },
    ]) {
      expect(EffectActionSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('limits direct returned Raid-base replay to its fixed resting sideline contract', () => {
    const complete = {
      type: 'playCard',
      target: 'directReturnedRaidBase',
      playState: 'resting',
      zones: ['sidelined'],
      restrictions: { zones: ['sidelined'], energyMax: 2 },
    };
    expect(EffectActionSchema.safeParse(complete).success).toBe(true);
    for (const invalid of [
      { ...complete, playState: 'active' },
      { ...complete, zones: ['hand'] },
      { ...complete, restrictions: { zones: ['sidelined'] } },
      { ...complete, restrictions: { zones: ['hand'], energyMax: 2 } },
      { ...complete, minSelection: 1 },
      { ...complete, destinationZone: 'frontLine' },
    ]) {
      expect(EffectActionSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('accepts shared-current-BP selection relations on sideline actions', () => {
    const action = {
      type: 'sideline',
      target: 'opponentChoice',
      count: 2,
      restrictions: {
        zones: ['frontLine'],
        targetField: 'opponent',
        type: 'character',
        bpMax: 2000,
      },
      selectionRelation: { type: 'sharedAttribute', attribute: 'currentBp' },
    };

    expect(CanonicalEffectActionSchema.safeParse(action).success).toBe(true);
    expect(EffectActionSchema.safeParse(action).success).toBe(true);
  });

  it('rejects unsupported selection relation shapes', () => {
    expect(
      EffectActionSchema.safeParse({
        type: 'sideline',
        target: 'opponentChoice',
        selectionRelation: { type: 'sharedBp', attribute: 'currentBp' },
      }).success,
    ).toBe(false);
    expect(
      EffectActionSchema.safeParse({
        type: 'sideline',
        target: 'opponentChoice',
        selectionRelation: { type: 'sharedAttribute', attribute: 'baseBp' },
      }).success,
    ).toBe(false);
  });

  it('continues accepting ordinary multi-target sideline actions without selection relations', () => {
    expect(
      EffectActionSchema.safeParse({
        type: 'sideline',
        target: 'opponentChoice',
        count: 2,
        restrictions: { zones: ['frontLine'], targetField: 'opponent', type: 'character' },
      }).success,
    ).toBe(true);
  });

  it('rejects preventAttacking and preventBlocking on continuous/passive abilities', () => {
    for (const actionType of ['preventAttacking', 'preventBlocking'] as const) {
      expect(
        CardAbilitySchema.safeParse({
          id: `cont-${actionType}`,
          timing: 'continuous',
          actions: [{ type: actionType, target: 'self' }],
        }).success,
      ).toBe(false);

      expect(
        CardAbilitySchema.safeParse({
          id: `turn-${actionType}`,
          timing: 'duringYourTurn',
          actions: [{ type: actionType, target: 'self' }],
        }).success,
      ).toBe(false);

      expect(
        GrantedAbilityValueSchema.safeParse({
          id: `granted-${actionType}`,
          timing: 'continuous',
          actions: [{ type: actionType, target: 'self' }],
        }).success,
      ).toBe(false);

      expect(
        GrantedAbilityValueSchema.safeParse({
          id: `granted-passive-${actionType}`,
          timing: 'passive',
          actions: [{ type: actionType, target: 'self' }],
        }).success,
      ).toBe(false);

      expect(
        CardAbilitySchema.safeParse({
          id: `played-${actionType}`,
          timing: 'onPlayed',
          actions: [{ type: actionType, target: 'self' }],
        }).success,
      ).toBe(true);
    }

    expect(
      CardAbilitySchema.safeParse({
        id: 'cont-replacement',
        timing: 'continuous',
        actions: [
          { type: 'replacementEffect', effectType: 'cannotAttack' },
          { type: 'replacementEffect', effectType: 'cannotBlock' },
        ],
      }).success,
    ).toBe(true);
  });
});

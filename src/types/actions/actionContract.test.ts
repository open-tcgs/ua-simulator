import { describe, expect, expectTypeOf, it } from 'vitest';
import { CardAbilitySchema, CanonicalEffectActionSchema, EffectActionSchema } from './schemas';
import { MoveToZoneActionSchema } from './moveToZone';
import type { EffectAction } from './publicTypes';

const draw = { id: 'nested-draw', timing: 'onPlayed', actions: [{ type: 'draw', count: 1 }] };
const bpCap = { stat: 'currentBp', value: 6000 };

describe('conditional BP duration', () => {
  const condition = { type: 'zoneCheck', value: 'frontLine' };
  const bp = { type: 'modifyBP', amount: 500, duration: 'turn' };

  it('preserves duration overrides in the canonical action', () => {
    const action = {
      ...bp,
      conditionalDuration: [{ conditions: [condition], duration: 'untilStartOfNextTurn' }],
    };
    expect(CanonicalEffectActionSchema.parse(action)).toMatchObject(action);
  });

  it.each(
    [
      [],
      [{ conditions: [], duration: 'turn' }],
      [{ conditions: [condition], duration: 'permanent' }],
    ].map((overrides) => [overrides]),
  )('rejects invalid duration overrides %j', (conditionalDuration) => {
    expect(CanonicalEffectActionSchema.safeParse({ ...bp, conditionalDuration }).success).toBe(
      false,
    );
  });
});

const invalidActions = [
  ...(
    [
      ['exact target groups', { targetGroups: [{ count: 2, restrictions: { color: ['red'] } }] }],
      ['ranged target groups', { targetGroups: [{ minCount: 1, maxCount: 2 }] }],
      ['shared BP', { selectionRelation: { type: 'sharedAttribute', attribute: 'currentBp' } }],
      [
        'conditional uniqueness',
        {
          conditionalRestrictions: [
            {
              conditions: [{ type: 'duringYourTurn' }],
              restrictions: { anyOf: [{ uniqueProperty: 'name' }] },
            },
          ],
        },
      ],
    ] as const
  ).map(
    ([label, dependent]) =>
      [
        `combined BP cap with ${label}`,
        {
          type: 'sideline',
          target: 'opponentChoice',
          restrictions: { selectionStatSumMax: bpCap },
          ...dependent,
        },
      ] as const,
  ),
  [
    'conditional combined BP cap with overlapping target groups',
    {
      type: 'sideline',
      target: 'opponentChoice',
      targetGroups: [
        { count: 4, restrictions: { color: ['red'] } },
        { count: 4, restrictions: { color: ['red', 'green'] } },
        { count: 4, restrictions: { color: ['blue'] } },
      ],
      conditionalRestrictions: [
        { conditions: [{ type: 'duringYourTurn' }], restrictions: { selectionStatSumMax: bpCap } },
      ],
    },
  ],
  ...(['base', 'conditional', 'group'] as const).flatMap((site) =>
    [1, 3].map((depth) => {
      let restrictions: Record<string, unknown> = {
        selectionStatSumMax: { stat: 'currentBp', value: 6000 },
      };
      for (let level = 0; level < depth; level += 1) restrictions = { anyOf: [restrictions] };
      return [
        `combined BP cap nested ${depth} levels inside ${site} anyOf`,
        {
          type: 'sideline',
          target: 'opponentChoice',
          ...(site === 'base' ? { restrictions } : {}),
          ...(site === 'conditional'
            ? {
                conditionalRestrictions: [
                  { conditions: [{ type: 'duringYourTurn' }], restrictions },
                ],
              }
            : {}),
          ...(site === 'group' ? { targetGroups: [{ count: 2, restrictions }] } : {}),
        },
      ] as const;
    }),
  ),
  [
    'conditional combined BP cap on a noninteractive sideline',
    {
      type: 'sideline',
      target: 'opponentAll',
      conditionalRestrictions: [
        {
          conditions: [{ type: 'duringYourTurn' }],
          restrictions: { selectionStatSumMax: { stat: 'currentBp', value: 6000 } },
        },
      ],
    },
  ],
  [
    'conditional combined BP cap on an unsupported action',
    {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'hand',
      conditionalRestrictions: [
        {
          conditions: [{ type: 'duringYourTurn' }],
          restrictions: { selectionStatSumMax: { stat: 'currentBp', value: 6000 } },
        },
      ],
    },
  ],
  [
    'combined BP cap inside an individual target group',
    {
      type: 'sideline',
      target: 'opponentChoice',
      targetGroups: [
        {
          count: 2,
          restrictions: { selectionStatSumMax: { stat: 'currentBp', value: 6000 } },
        },
      ],
    },
  ],
  [
    'combined BP cap on a noninteractive sideline action',
    {
      type: 'sideline',
      target: 'opponentAll',
      restrictions: { selectionStatSumMax: { stat: 'currentBp', value: 6000 } },
    },
  ],
  [
    'retired under-card removal action',
    { type: 'removeFromUnder', count: 1, destinationZone: 'hand' },
  ],
  ['retired detach action', { type: 'detachCard', count: 1, destinationZone: 'hand' }],
  [
    'retired placement action',
    { type: 'placeUnderTarget', sourceRestrictions: {}, destinationRestrictions: {} },
  ],
  ['retired reveal action', { type: 'revealFromUnder', parentRestrictions: {} }],
  [
    'missing saved-result key',
    { type: 'moveToZone', target: 'savedResult', destinationZone: 'hand' },
  ],
  [
    'blank saved-result key',
    { type: 'moveToZone', target: 'savedResult', resultKey: '  ', destinationZone: 'hand' },
  ],
  ['missing remainder key', { type: 'playCard', target: 'savedResultRemainder' }],
  [
    'saved-result target on a handler without a key field',
    { type: 'reduceExtraDrawCost', target: 'savedResult', amount: 1 },
  ],
  ['missing target group', { type: 'modifyBP', target: 'targetGroup', amount: 1000 }],
  [
    'blank target group',
    { type: 'modifyBP', target: 'targetGroup', targetGroup: '  ', amount: 1000 },
  ],
  [
    'impossible action bounds',
    {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'hand',
      minSelection: 2,
      maxSelection: 1,
    },
  ],
  [
    'impossible restriction bounds',
    { type: 'chooseTarget', target: 'choice', restrictions: { minSelection: 2, maxSelection: 1 } },
  ],
  [
    'restriction min above action max',
    {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'hand',
      maxSelection: 1,
      restrictions: { minSelection: 2 },
    },
  ],
  [
    'action min above restriction max',
    {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'hand',
      minSelection: 2,
      restrictions: { maxSelection: 1 },
    },
  ],
  [
    'unsupported detach target',
    { type: 'moveToZone', sourceZone: 'under', target: 'opponentAll', destinationZone: 'hand' },
  ],
  ['missing delayed ability', { type: 'delayedTrigger', abilityTiming: 'onPlayed' }],
  [
    'inherited phase timing',
    { type: 'delayedTrigger', delayedAbility: { ...draw, timing: 'onMainPhaseEnd' } },
  ],
  [
    'explicit phase timing',
    { type: 'delayedTrigger', abilityTiming: 'onTurnStart', delayedAbility: draw },
  ],
  [
    'passive observer timing',
    { type: 'delayedTrigger', delayedAbility: { ...draw, timing: 'continuous' } },
  ],
  [
    'unsupported observer duration',
    { type: 'delayedTrigger', delayedAbility: draw, duration: 'attack' },
  ],
  [
    'expiry-based observer with a conflicting finite limit',
    { type: 'delayedTrigger', delayedAbility: draw, repeatUntilExpiry: true, useLimit: 2 },
  ],
  [
    'expiry-based observer with a conflicting turn limit',
    { type: 'delayedTrigger', delayedAbility: draw, repeatUntilExpiry: true, oncePerTurn: true },
  ],
  [
    'interactive BP action with an exact triggering recipient',
    { type: 'modifyBP', target: 'triggeringCard', amount: 1000, isInteractive: true },
  ],
  ['zero observer uses', { type: 'delayedTrigger', delayedAbility: draw, useLimit: 0 }],
  ['fractional observer uses', { type: 'delayedTrigger', delayedAbility: draw, useLimit: 1.5 }],
  [
    'unsupported scheduled timing',
    {
      type: 'scheduleDelayedAbility',
      delayedAbility: draw,
      triggerPlayer: 'opponent',
      resultKey: 'chosen',
      duration: 'untilStartOfNextTurn',
    },
  ],
  [
    'empty scheduled result key',
    {
      type: 'scheduleDelayedAbility',
      delayedAbility: { ...draw, timing: 'onTurnStart' },
      triggerPlayer: 'opponent',
      resultKey: '',
      duration: 'untilStartOfNextTurn',
    },
  ],
  [
    'own main-end schedule with opponent trigger',
    {
      type: 'scheduleDelayedAbility',
      delayedAbility: { ...draw, timing: 'onMainPhaseEnd' },
      triggerPlayer: 'opponent',
      duration: 'turn',
    },
  ],
] as const;

describe('action capability contracts', () => {
  it('reports the exact nested cap path', () => {
    const result = CanonicalEffectActionSchema.safeParse({
      type: 'sideline',
      target: 'opponentChoice',
      restrictions: {
        anyOf: [{ anyOf: [{ selectionStatSumMax: { stat: 'currentBp', value: 6000 } }] }],
      },
    });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: ['restrictions', 'anyOf', 0, 'anyOf', 0, 'selectionStatSumMax'],
          }),
        ]),
      );
  });

  it('accepts a conditional combined BP cap on an interactive sideline action', () => {
    const action = {
      type: 'sideline',
      target: 'opponentChoice',
      count: 2,
      conditionalRestrictions: [
        {
          conditions: [{ type: 'duringYourTurn' }],
          restrictions: { selectionStatSumMax: { stat: 'currentBp', value: 6000 } },
        },
      ],
    };
    expect(CanonicalEffectActionSchema.safeParse(action).success).toBe(true);
    expect(EffectActionSchema.safeParse(action).success).toBe(true);
  });

  it.each(invalidActions)('rejects %s at canonical and public ingress', (_name, action) => {
    expect(CanonicalEffectActionSchema.safeParse(action).success).toBe(false);
    expect(EffectActionSchema.safeParse(action).success).toBe(false);
  });

  it.each([
    { type: 'moveToZone', target: 'savedResult', resultKey: 'selected', destinationZone: 'hand' },
    { type: 'playCard', target: 'savedResultRemainder', resultKey: 'selected' },
    { type: 'modifyBP', target: 'targetGroup', targetGroup: 'allies', amount: 1000 },
    {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'hand',
      minSelection: 0,
      maxSelection: 1,
    },
    {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'hand',
      minSelection: 1,
      maxSelection: 1,
    },
    {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'hand',
      maxSelection: 2,
      restrictions: { minSelection: 1 },
    },
    { type: 'delayedTrigger', delayedAbility: draw },
    { type: 'delayedTrigger', delayedAbility: draw, repeatUntilExpiry: true, duration: 'turn' },
    { type: 'modifyBP', target: 'triggeringCard', amount: 1000, duration: 'turn' },
    {
      type: 'delayedTrigger',
      abilityTiming: 'activateMain',
      delayedAbility: draw,
      useLimit: 2,
      duration: 'permanent',
    },
    {
      type: 'delayedTrigger',
      abilityTiming: 'onPlayed',
      delayedAbility: { ...draw, timing: 'onTurnStart' },
    },
    {
      type: 'scheduleDelayedAbility',
      delayedAbility: { ...draw, timing: 'onTurnStart' },
      triggerPlayer: 'opponent',
      resultKey: 'chosen',
      duration: 'untilStartOfNextTurn',
    },
    {
      type: 'scheduleDelayedAbility',
      delayedAbility: { ...draw, timing: 'onMainPhaseEnd' },
      triggerPlayer: 'self',
      duration: 'turn',
    },
  ])('preserves supported $type combinations', (action) => {
    expect(EffectActionSchema.parse(action)).toEqual(action);
  });

  it.each(['self', 'lastChosen', 'choice', 'opponentChoice'] as const)(
    'preserves detach mode %s',
    (target) => {
      expect(
        MoveToZoneActionSchema.parse({
          type: 'moveToZone',
          sourceZone: 'under',
          target,
          destinationZone: 'hand',
        }),
      ).toEqual({
        type: 'moveToZone',
        sourceZone: 'under',
        destinationZone: 'hand',
        target,
      });
    },
  );

  it('narrows required delayed payloads and scheduled timing in TypeScript', () => {
    expectTypeOf<undefined>().not.toMatchTypeOf<
      Extract<EffectAction, { type: 'delayedTrigger' }>['delayedAbility']
    >();
    type ScheduleAction = Extract<EffectAction, { type: 'scheduleDelayedAbility' }>;
    expectTypeOf<
      Extract<ScheduleAction, { triggerPlayer: 'opponent' }>['delayedAbility']['timing']
    >().toEqualTypeOf<'onTurnStart'>();
    expectTypeOf<
      Extract<ScheduleAction, { triggerPlayer: 'self' }>['delayedAbility']['timing']
    >().toEqualTypeOf<'onMainPhaseEnd' | 'onAttackPhaseStart'>();
  });

  it.each(invalidActions)('rejects %s inside choice and continuation actions', (_name, action) => {
    expect(
      CardAbilitySchema.safeParse({
        ...draw,
        actions: [],
        choices: [{ id: 'branch', description: 'Branch', actions: [action] }],
      }).success,
    ).toBe(false);
    expect(
      CardAbilitySchema.safeParse({
        ...draw,
        actions: [],
        noValidChoiceContinuation: { id: 'fallback', description: 'Fallback', actions: [action] },
      }).success,
    ).toBe(false);
  });

  it('checks nested delayed and granted abilities', () => {
    const invalidAbility = {
      ...draw,
      actions: [{ type: 'modifyBP', target: 'targetGroup', amount: 1000 }],
    };
    expect(
      EffectActionSchema.safeParse({ type: 'delayedTrigger', delayedAbility: invalidAbility })
        .success,
    ).toBe(false);
    expect(
      EffectActionSchema.safeParse({
        type: 'gainAbility',
        target: 'self',
        grantedAbility: invalidAbility,
      }).success,
    ).toBe(false);
  });

  it('reports the missing key at its authored location', () => {
    const result = CanonicalEffectActionSchema.safeParse({
      type: 'moveToZone',
      target: 'savedResult',
      destinationZone: 'hand',
    });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues).toEqual(
        expect.arrayContaining([expect.objectContaining({ path: ['resultKey'] })]),
      );
  });
});

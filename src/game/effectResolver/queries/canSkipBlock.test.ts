import { embeddedTestCard } from '../../test/factories';
import { Card, CombatState, GameState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { canSkipBlock, getRequiredBlockerIdsForCurrentAttack } from './canSkipBlock';
import { createTestCard, createTestGameState, createTestField } from '../../test/factories';

describe('canSkipBlock', () => {
  const createHigherBlockAttacker = (overrides: Partial<Card> = {}): Card =>
    createTestCard({
      gameCardId: 'higherBlockAttacker',
      power: 4000,
      abilities: [
        {
          id: 'higherBlockAttacker-blocking-requirement',
          timing: 'continuous',
          actions: [],
          blockingRequirement: { bp: 'higherThanAttacker' },
        },
      ],
      ...overrides,
    });

  const setAttacker = (G: GameState, attacker: Card) => {
    G.playerField.frontLine = [attacker];
    G.combatState!.attackerZone = 'frontLine';
    G.combatState!.attackerIndex = 0;
    G.combatState!.attackerCardId = attacker.gameCardId;
  };

  const createMockState = (forceBlock: boolean = false, frontLine: Card[] = []): GameState => {
    return createTestGameState({
      playerId: '0',
      playerTwoId: '1',
      playerField: createTestField({
        frontLine: [
          createTestCard({
            gameCardId: 'attacker',
            keywords: forceBlock ? { forceBlock: { name: 'forceBlock', value: 1 } } : {},
          }),
        ],
      }),
      playerTwoField: createTestField({
        frontLine,
      }),
      combatState: {
        attackerId: '0',
        attackerZone: 'frontLine',
        attackerIndex: 0,
        blockerIndex: null,
        targetedLife: [],
        lifeToTarget: 1,
        targetedPlayer: '1',
        forceBlockActive: forceBlock,
        snipeTargetIndex: null,
      } as CombatState,
    });
  };

  it('should allow skipping without forceBlock', () => {
    const G = createMockState(false, [createTestCard({ power: 3000, restForDuration: 0 })]);
    // Player 2 is the defender
    expect(canSkipBlock(G, '1')).toBe(true);
  });

  it('should NOT allow skipping if the attacker has forceBlock and there is a legal blocker', () => {
    const G = createMockState(true, [createTestCard({ power: 3000, restForDuration: 0 })]);
    expect(canSkipBlock(G, '1')).toBe(false);
  });

  it('should allow skipping if the attacker has forceBlock but no units in front line', () => {
    const G = createMockState(true, []);
    expect(canSkipBlock(G, '1')).toBe(true);
  });

  it('should allow skipping if the attacker has forceBlock but all units are resting', () => {
    const restingCard = createTestCard({ power: 3000 });
    restingCard.restForDuration = 1;
    const G = createMockState(true, [restingCard]);
    expect(canSkipBlock(G, '1')).toBe(true);
  });

  it('should allow skipping if the attacker has forceBlock but units are not legal blockers', () => {
    const weakCard = createTestCard({ power: 2000, restForDuration: 0 });
    const G = createMockState(true, [weakCard]);
    G.combatState!.cantBeBlockedBpLessEqual = 3000;

    expect(canSkipBlock(G, '1')).toBe(true);
  });

  it('should NOT allow skipping if at least one unit is a legal blocker', () => {
    const restingCard = createTestCard({ power: 5000, restForDuration: 1 });
    const legalCard = createTestCard({ power: 3000, restForDuration: 0 });

    const G = createMockState(true, [restingCard, legalCard]);
    expect(canSkipBlock(G, '1')).toBe(false);
  });

  it('uses the current attacker after a grant and ignores resting or ineligible defenders', () => {
    const G = createMockState(false, [
      createTestCard({ gameCardId: 'weak', power: 2000, restForDuration: 0 }),
      createTestCard({ gameCardId: 'resting', power: 5000, restForDuration: 1 }),
      createTestCard({ gameCardId: 'legal', power: 4000, restForDuration: 0 }),
    ]);
    G.combatState!.cantBeBlockedBpLessEqual = 3000;
    expect(canSkipBlock(G, '1')).toBe(true);
    G.playerField.frontLine[0]!.tempKeywords.forceBlock = { name: 'forceBlock', value: 1 };
    expect(canSkipBlock(G, '1')).toBe(false);
    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['legal']);
    G.playerTwoField.frontLine[2]!.restForDuration = 1;
    expect(canSkipBlock(G, '1')).toBe(true);
  });

  it('allows Skip after forceBlock is lost despite the declaration snapshot', () => {
    const G = createMockState(true, [createTestCard({ restForDuration: 0 })]);
    expect(canSkipBlock(G, '1')).toBe(false);
    delete embeddedTestCard(G.playerField.frontLine[0]!).keywords.forceBlock;
    expect(canSkipBlock(G, '1')).toBe(true);
  });

  it('keeps a mandatory defender ahead of a generic forceBlock grant', () => {
    const G = createMockState(true, [
      createTestCard({ gameCardId: 'ordinary', restForDuration: 0 }),
      createTestCard({
        gameCardId: 'mandatory',
        restForDuration: 0,
        keywords: { mustBlockIfAble: { name: 'mustBlockIfAble', value: 1 } },
      }),
    ]);
    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['mandatory']);
  });

  it('requires only blockers strictly higher than a higher-block attacker when any exist', () => {
    const G = createMockState(false, [
      createTestCard({ gameCardId: 'lower', power: 2000, restForDuration: 0 }),
      createTestCard({ gameCardId: 'higher', power: 5000, restForDuration: 0 }),
    ]);
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 'higherBlockAttacker',
        power: 4000,
        abilities: [
          {
            id: 'higherBlockAttacker-blocking-requirement',
            timing: 'continuous',
            actions: [],
            blockingRequirement: { bp: 'higherThanAttacker' },
          },
        ],
      }),
    ];

    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['higher']);
    expect(canSkipBlock(G, '1')).toBe(false);
  });

  it('falls back to ordinary mandatory blockers when no higher blocker exists', () => {
    const mandatory = createTestCard({
      gameCardId: 'mandatory',
      power: 2000,
      restForDuration: 0,
      keywords: { mustBlockIfAble: { name: 'mustBlockIfAble', value: 1 } },
    });
    const G = createMockState(false, [mandatory]);
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 'higherBlockAttacker',
        power: 4000,
        abilities: [
          {
            id: 'higherBlockAttacker-blocking-requirement',
            timing: 'continuous',
            actions: [],
            blockingRequirement: { bp: 'higherThanAttacker' },
          },
        ],
      }),
    ];

    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['mandatory']);
  });

  it('does not require a fallback blocker when no higher blocker exists', () => {
    const G = createMockState(false, [
      createTestCard({ gameCardId: 'equal', power: 4000, restForDuration: 0 }),
      createTestCard({ gameCardId: 'lower', power: 2000, restForDuration: 0 }),
    ]);
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 'higherBlockAttacker',
        power: 4000,
        abilities: [
          {
            id: 'higherBlockAttacker-blocking-requirement',
            timing: 'continuous',
            actions: [],
            blockingRequirement: { bp: 'higherThanAttacker' },
          },
        ],
      }),
    ];

    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual([]);
    expect(canSkipBlock(G, '1')).toBe(true);
  });

  it('uses effective BP and ignores an ineligible or rested higher blocker', () => {
    const G = createMockState(false, [
      createTestCard({ gameCardId: 'rested-higher', power: 5000 }),
      createTestCard({ gameCardId: 'blocked-higher', power: 5000, restForDuration: 0 }),
    ]);
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 'higherBlockAttacker',
        power: 4000,
        abilities: [
          {
            id: 'higherBlockAttacker-blocking-requirement',
            timing: 'continuous',
            actions: [],
            blockingRequirement: { bp: 'higherThanAttacker' },
          },
        ],
      }),
    ];
    G.playerTwoField.frontLine[0]!.restForDuration = 1;
    G.combatState!.cantBeBlockedBpLessEqual = 5000;

    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual([]);
    expect(canSkipBlock(G, '1')).toBe(true);
  });

  it('ignores a suppressed HigherBlockAttacker ability', () => {
    const G = createMockState(false, [
      createTestCard({ gameCardId: 'ordinary', power: 5000, restForDuration: 0 }),
    ]);
    const higherBlockAttacker = createTestCard({
      gameCardId: 'higherBlockAttacker',
      power: 4000,
      abilitiesSuppressed: true,
      abilities: [
        {
          id: 'higherBlockAttacker-blocking-requirement',
          timing: 'continuous',
          actions: [],
          blockingRequirement: { bp: 'higherThanAttacker' },
        },
      ],
    });
    G.playerField.frontLine = [higherBlockAttacker];

    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual([]);
    expect(canSkipBlock(G, '1')).toBe(true);
  });

  it('prioritizes mandatory higher blockers and ignores unrelated pairs', () => {
    const G = createMockState(false, [
      createTestCard({
        gameCardId: 'mandatory-higher',
        power: 5000,
        restForDuration: 0,
        keywords: { mustBlockIfAble: { name: 'mustBlockIfAble', value: 1 } },
      }),
      createTestCard({ gameCardId: 'ordinary-higher', power: 6000, restForDuration: 0 }),
    ]);
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 'higherBlockAttacker',
        power: 4000,
        abilities: [
          {
            id: 'higherBlockAttacker-blocking-requirement',
            timing: 'continuous',
            actions: [],
            blockingRequirement: { bp: 'higherThanAttacker' },
          },
        ],
      }),
    ];
    G.fieldEffects.push(
      {
        type: 'forceBlockPair',
        blockerCardId: 'mandatory-higher',
        attackerCardId: 'higherBlockAttacker',
        sourceCardId: 'source',
        playerId: '0',
        duration: 'turn',
      },
      {
        type: 'forceBlockPair',
        blockerCardId: 'ordinary-higher',
        attackerCardId: 'other-attacker',
        sourceCardId: 'source',
        playerId: '0',
        duration: 'turn',
      },
    );

    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['mandatory-higher']);
  });

  it('honors the live conditional requirement and temporary ability lifetime', () => {
    const G = createMockState(false, [
      createTestCard({ gameCardId: 'higher', power: 5000, restForDuration: 0 }),
    ]);
    const higherBlockAttacker = createHigherBlockAttacker({
      abilities: [
        {
          id: 'conditional-higherBlockAttacker',
          timing: 'continuous',
          actions: [],
          conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
          blockingRequirement: { bp: 'higherThanAttacker' },
        },
      ],
    });
    setAttacker(G, higherBlockAttacker);

    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual([]);
    higherBlockAttacker.abilities[0]!.conditions = [{ type: 'zoneCheck', value: 'frontLine' }];
    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['higher']);

    higherBlockAttacker.abilities = [];
    higherBlockAttacker.tempAbilities = [
      {
        id: 'temporary-higherBlockAttacker',
        timing: 'continuous',
        actions: [],
        blockingRequirement: { bp: 'higherThanAttacker' },
      },
    ];
    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['higher']);
    higherBlockAttacker.tempAbilities = [];
    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual([]);
  });

  it('re-evaluates live attacker and defender BP changes strictly', () => {
    const G = createMockState(false, [
      createTestCard({ gameCardId: 'candidate', power: 5000, restForDuration: 0 }),
    ]);
    const higherBlockAttacker = createHigherBlockAttacker();
    setAttacker(G, higherBlockAttacker);

    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['candidate']);
    G.playerTwoField.frontLine[0]!.tempBP = -1000;
    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual([]);
    G.playerTwoField.frontLine[0]!.tempBP = 1000;
    higherBlockAttacker.tempBP = 2000;
    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual([]);
  });

  it('re-evaluates the BP ceiling using current BP and ignores resting blockers', () => {
    const candidate = createTestCard({ gameCardId: 'candidate', power: 3500, restForDuration: 0 });
    const G = createMockState(false, [
      createTestCard({ gameCardId: 'rested', power: 2000, restForDuration: 1 }),
      candidate,
    ]);
    const attacker = createTestCard({
      abilities: [
        {
          id: 'capped-blocking',
          timing: 'continuous',
          actions: [],
          blockingRequirement: { bp: 'atMost', value: 3000 },
        },
      ],
    });
    setAttacker(G, attacker);

    expect(canSkipBlock(G, '1')).toBe(true);
    G.playerTwoField.frontLine[1]!.tempBP = -500;
    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['candidate']);
    expect(canSkipBlock(G, '1')).toBe(false);
    attacker.abilities = [];
    expect(canSkipBlock(G, '1')).toBe(true);
  });

  it('keeps generic force block active when HigherBlockAttacker has no higher candidate', () => {
    const G = createMockState(true, [
      createTestCard({ gameCardId: 'equal', power: 4000, restForDuration: 0 }),
    ]);
    setAttacker(
      G,
      createHigherBlockAttacker({ keywords: { forceBlock: { name: 'forceBlock', value: 1 } } }),
    );

    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['equal']);
    expect(canSkipBlock(G, '1')).toBe(false);
  });

  it('does not let a lower paired blocker widen the higher-only HigherBlockAttacker set', () => {
    const G = createMockState(false, [
      createTestCard({ gameCardId: 'lower-paired', power: 2000, restForDuration: 0 }),
      createTestCard({ gameCardId: 'higher-ordinary', power: 5000, restForDuration: 0 }),
    ]);
    setAttacker(G, createHigherBlockAttacker());
    G.fieldEffects.push({
      type: 'forceBlockPair',
      blockerCardId: 'lower-paired',
      attackerCardId: 'higherBlockAttacker',
      sourceCardId: 'source',
      playerId: '0',
      duration: 'turn',
    });

    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['higher-ordinary']);
  });

  it('requires the union of multiple able mandatory defenders', () => {
    const G = createMockState(false, [
      createTestCard({
        gameCardId: 'mandatory-a',
        power: 2000,
        restForDuration: 0,
        keywords: { mustBlockIfAble: { name: 'mustBlockIfAble', value: 1 } },
      }),
      createTestCard({
        gameCardId: 'mandatory-b',
        power: 3000,
        restForDuration: 0,
        keywords: { mustBlockIfAble: { name: 'mustBlockIfAble', value: 1 } },
      }),
    ]);
    setAttacker(G, createHigherBlockAttacker());

    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['mandatory-a', 'mandatory-b']);
  });

  it('drops a matching force pair when its blocker rests or leaves', () => {
    const G = createMockState(false, [
      createTestCard({ gameCardId: 'paired', power: 2000, restForDuration: 0 }),
    ]);
    setAttacker(G, createTestCard({ gameCardId: 'attacker', power: 4000 }));
    G.fieldEffects.push({
      type: 'forceBlockPair',
      blockerCardId: 'paired',
      attackerCardId: 'attacker',
      sourceCardId: 'source',
      playerId: '0',
      duration: 'turn',
    });
    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual(['paired']);
    G.playerTwoField.frontLine[0]!.restForDuration = 1;
    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual([]);
    G.playerTwoField.frontLine = [];
    expect(getRequiredBlockerIdsForCurrentAttack(G, '1')).toEqual([]);
  });
});

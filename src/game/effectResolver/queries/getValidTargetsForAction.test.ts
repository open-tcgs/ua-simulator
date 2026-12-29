import { describe, it, expect } from 'vitest';
import type { SwapAction } from '../../../types/actions/swap';
import { createTestCard, createTestGameState } from '../../test/factories';
import { isTargetProtected } from './isTargetProtected';
import { getValidTargetsForAction } from './getValidTargetsForAction';

describe('getValidTargetsForAction - effect immunity vs choose protection', () => {
  it.each(['modifyBP', 'moveToZone'] as const)(
    'allows choosing a character immune to %s without bypassing explicit choice bans',
    (type) => {
      const G = createTestGameState();
      G.playerField.frontLine = [createTestCard({ gameCardId: 'source' })];
      G.playerTwoField.frontLine = ([type, 'choose', 'all'] as const).map((action) =>
        createTestCard({
          gameCardId: action,
          abilities: [
            {
              id: 'protection-' + action,
              timing: 'continuous',
              actions: [],
              protection: [
                {
                  actions: [action],
                  sourceOwner: 'opponent',
                  ...(action === 'modifyBP' ? { modifierSign: 'negative' as const } : {}),
                  ...(action === 'moveToZone' ? { destinationZone: 'hand' as const } : {}),
                },
              ],
            },
          ],
        }),
      );
      const action: Parameters<typeof getValidTargetsForAction>[1] =
        type === 'modifyBP'
          ? { type, amount: -500, target: 'opponentChoice', restrictions: { zones: ['frontLine'] } }
          : {
              type,
              destinationZone: 'hand',
              target: 'opponentChoice',
              restrictions: { zones: ['frontLine'] },
            };
      expect(getValidTargetsForAction(G, action, '0', 'source')).toEqual([type]);
    },
  );
  it('allows selecting sideline-immune characters while still blocking choose and all protection', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [createTestCard({ gameCardId: 'source' })];
    G.playerTwoField.frontLine = [
      createTestCard({ gameCardId: 'unprotected', power: 4000 }),
      createTestCard({
        gameCardId: 'sideline-protected',
        power: 4000,
        abilities: [
          {
            id: 'sideline-immunity',
            timing: 'continuous',
            actions: [],
            protection: [{ actions: ['sideline'], sourceOwner: 'any' }],
          },
        ],
      }),
      createTestCard({
        gameCardId: 'choose-protected',
        power: 4000,
        abilities: [
          {
            id: 'choose-immunity',
            timing: 'continuous',
            actions: [],
            protection: [{ actions: ['choose'], sourceOwner: 'any' }],
          },
        ],
      }),
      createTestCard({
        gameCardId: 'all-protected',
        power: 4000,
        abilities: [
          {
            id: 'all-immunity',
            timing: 'continuous',
            actions: [],
            protection: [{ actions: ['all'], sourceOwner: 'any' }],
          },
        ],
      }),
    ];
    const action = {
      type: 'sideline',
      target: 'opponentDecision',
      restrictions: { zones: ['frontLine'], targetField: 'opponent' },
    } satisfies Parameters<typeof getValidTargetsForAction>[1];

    expect(getValidTargetsForAction(G, action, '0', 'source')).toEqual([
      'unprotected',
      'sideline-protected',
      'choose-protected',
    ]);
    expect(
      getValidTargetsForAction(G, { ...action, target: 'opponentChoice' }, '0', 'source'),
    ).toEqual(['unprotected', 'sideline-protected']);
  });
});

describe('getValidTargetsForAction - single-partner swaps', () => {
  it('limits an opposite-line swap to cards on the other field line', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source' });
    const sameLine = createTestCard({ gameCardId: 'same-line' });
    const otherLine = createTestCard({ gameCardId: 'other-line' });
    G.playerField.frontLine = [source, sameLine];
    G.playerField.energyLine = [otherLine];

    const unrestricted: SwapAction = {
      type: 'swap',
      target: 'choice',
      restrictions: {
        targetField: 'self',
        type: 'character',
        zones: ['frontLine', 'energyLine'],
        maxSelection: 1,
      },
    };
    const oppositeLine: SwapAction = {
      ...unrestricted,
      restrictions: { ...unrestricted.restrictions, sameLine: false },
    };

    expect(getValidTargetsForAction(G, unrestricted, '0', source.gameCardId)).toEqual([
      sameLine.gameCardId,
      otherLine.gameCardId,
    ]);
    expect(getValidTargetsForAction(G, oppositeLine, '0', source.gameCardId)).toEqual([
      otherLine.gameCardId,
    ]);
  });
});

describe('getValidTargetsForAction - previously chosen swaps', () => {
  it.each(['neither', 'front', 'energy'])(
    'returns the whole pair when neither card is blocked (%s)',
    (blocked) => {
      const G = createTestGameState({
        activeResolution: {
          phase: 'CHOOSING_BRANCH',
          playerId: '0',
          sourceCardId: 'source',
          targets: [],
          targetHistory: [['front', 'energy']],
        },
      });
      G.playerTwoField.frontLine = [
        createTestCard({
          gameCardId: 'front',
          prohibitedFieldEntryZones: blocked === 'front' ? ['energyLine'] : [],
        }),
      ];
      G.playerTwoField.energyLine = [
        createTestCard({
          gameCardId: 'energy',
          canMoveToFrontLine: blocked !== 'energy',
        }),
      ];

      expect(
        getValidTargetsForAction(G, { type: 'swap', target: 'lastChosen' }, '0', 'source'),
      ).toEqual(blocked === 'neither' ? ['front', 'energy'] : []);
    },
  );
});

describe('getValidTargetsForAction - playCard', () => {
  type TestAction = Parameters<typeof getValidTargetsForAction>[1];

  const sameBpAction: TestAction = {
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

  it('should search action zones for canonical playCard', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'sidelined-1',
      name: 'Test Card',
    });
    G.playerField.sidelined = [card];
    G.playerField.hand = [];

    const action: TestAction = {
      type: 'playCard',
      target: 'choice',
      zones: ['sidelined'],
    };

    const targets = getValidTargetsForAction(G, action, '0');
    expect(targets).toContain('sidelined-1');
  });

  it('should not find cards outside action zones', () => {
    const G = createTestGameState();
    const card = createTestCard({
      gameCardId: 'hand-1',
      name: 'Test Card',
    });
    G.playerField.hand = [card];
    G.playerField.sidelined = [];

    const action: TestAction = {
      type: 'playCard',
      target: 'choice',
      zones: ['sidelined'],
    };

    const targets = getValidTargetsForAction(G, action, '0');
    expect(targets).not.toContain('hand-1');
  });

  it('should find cards in "under" zone of a sidelined unit', () => {
    const G = createTestGameState();
    const baseCard = createTestCard({ gameCardId: 'base-1', name: 'Base Card' });
    const topCard = createTestCard({
      gameCardId: 'top-1',
      name: 'Top Card',
      cardsUnder: [baseCard],
    });

    G.playerField.sidelined = [topCard];

    const action: TestAction = {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'hand',
      restrictions: { zones: ['under'] },
    };

    const targets = getValidTargetsForAction(G, action, '0');
    expect(targets).toContain('base-1');
  });

  it('should scope detachCard choice targets to cards under the source card', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({
      gameCardId: 'eva-079',
      cardsUnder: [
        createTestCard({ gameCardId: 'under-one', name: 'Under One', color: 'red' }),
        createTestCard({ gameCardId: 'under-two', name: 'Under Two', color: 'red' }),
      ],
    });
    const otherParent = createTestCard({
      gameCardId: 'other-parent',
      cardsUnder: [
        createTestCard({ gameCardId: 'under-other', name: 'Under Other', color: 'red' }),
      ],
    });

    G.playerField.frontLine = [sourceCard, otherParent];

    const action: TestAction = {
      type: 'moveToZone',
      sourceZone: 'under',
      target: 'choice',
      count: 2,
      destinationZone: 'hand',
    };

    const targets = getValidTargetsForAction(G, action, '0', 'eva-079');
    expect(targets).toEqual(['under-one', 'under-two']);
    expect(targets).not.toContain('under-other');
  });

  it('should scan under-cards from parent cards in requested detachCard zones', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ gameCardId: 'source-card' });
    const frontParent = createTestCard({
      gameCardId: 'front-parent',
      cardsUnder: [
        createTestCard({ gameCardId: 'front-under', name: 'Front Under', visibility: 'private' }),
      ],
    });
    const energyParent = createTestCard({
      gameCardId: 'energy-parent',
      cardsUnder: [
        createTestCard({ gameCardId: 'energy-under', name: 'Energy Under', visibility: 'private' }),
      ],
    });
    const sidelineParent = createTestCard({
      gameCardId: 'sideline-parent',
      cardsUnder: [
        createTestCard({
          gameCardId: 'sideline-under',
          name: 'Sideline Under',
          visibility: 'private',
        }),
      ],
    });

    G.playerField.frontLine = [sourceCard, frontParent];
    G.playerField.energyLine = [energyParent];
    G.playerField.sidelined = [sidelineParent];

    const action: TestAction = {
      type: 'moveToZone',
      sourceZone: 'under',
      target: 'choice',
      count: 2,
      destinationZone: 'sidelined',
      parentRestrictions: { zones: ['frontLine', 'energyLine'], targetField: 'self' },
      restrictions: {
        visibility: 'hidden',
      },
    };

    const targets = getValidTargetsForAction(G, action, '0', 'source-card');
    expect(targets).toEqual(['front-under', 'energy-under']);
    expect(targets).not.toContain('sideline-under');
  });

  it('should resolve lastMovedCard restrictions for follow-up playCard actions', () => {
    const G = createTestGameState();
    const movedCard = createTestCard({
      gameCardId: 'moved-card',
      name: 'Moved Card',
    });
    const otherCard = createTestCard({
      gameCardId: 'other-card',
      name: 'Other Card',
    });

    G.playerField.sidelined = [movedCard, otherCard];
    G.activeResolution = {
      sourceCardId: 'source-card',
      targets: [],
      lastMovedCardId: 'moved-card',
    };

    const action: TestAction = {
      type: 'playCard',
      target: 'choice',
      zones: ['sidelined'],
      restrictions: { cardId: 'lastMovedCard' },
    };

    const targets = getValidTargetsForAction(G, action, '0', 'source-card');
    expect(targets).toEqual(['moved-card']);
  });

  it('should filter opponentChoice targets by last moved card required energy or base BP', () => {
    const G = createTestGameState();
    const discardedCard = createTestCard({
      gameCardId: 'discarded-card',
      requiredEnergy: 2,
      power: 3500,
      affinities: 'Arcane Guard',
    });
    const energyMatch = createTestCard({
      gameCardId: 'energy-match',
      requiredEnergy: 2,
      power: 4000,
    });
    const bpMatch = createTestCard({
      gameCardId: 'bp-match',
      requiredEnergy: 5,
      power: 3500,
    });
    const miss = createTestCard({
      gameCardId: 'miss',
      requiredEnergy: 4,
      power: 4000,
    });

    G.playerField.sidelined = [discardedCard];
    G.playerTwoField.frontLine = [energyMatch, bpMatch, miss];
    G.activeResolution = {
      sourceCardId: 'source-card',
      targets: [],
      lastMovedCardId: 'discarded-card',
    };

    const action: TestAction = {
      type: 'modifyBP',
      target: 'opponentChoice',
      amount: -3000,
      restrictions: {
        zones: ['frontLine'],
        targetField: 'opponent',
        type: 'character',
        matchesLastMovedCardAnyOf: ['requiredEnergy', 'basePower'],
      },
    };

    const targets = getValidTargetsForAction(G, action, '0', 'source-card');
    expect(targets).toEqual(['energy-match', 'bp-match']);
    expect(targets).not.toContain('miss');
  });

  it('uses the captured last-moved current BP for dynamic target discovery', () => {
    const G = createTestGameState();
    G.playerTwoField.frontLine = [
      createTestCard({ gameCardId: 'at-captured-bp', type: 'character', power: 5000 }),
      createTestCard({ gameCardId: 'above-captured-bp', type: 'character', power: 5500 }),
    ];
    G.activeResolution = {
      sourceCardId: 'source-card',
      lastMovedCardId: 'sacrificed-card',
      lastMovedCardCurrentBp: 5000,
    };

    const action: TestAction = {
      type: 'sideline',
      target: 'opponentChoice',
      count: 1,
      restrictions: {
        zones: ['frontLine'],
        targetField: 'opponent',
        dynamicBpMax: { source: 'lastMovedCard', attribute: 'currentBp' },
      },
    };

    expect(getValidTargetsForAction(G, action, '0', 'source-card')).toEqual(['at-captured-bp']);
  });

  it('should exclude an allied SampleBR from opponent character targeting while SampleEF aura is active', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 'opponent-source',
        name: 'Opponent Source',
        type: 'character',
      }),
    ];
    G.playerTwoField.frontLine = [
      createTestCard({
        gameCardId: 'fixtureDR',
        name: 'SampleEF SampleBS',
        abilities: [
          {
            id: 'fixtureDR-protection',
            timing: 'duringOpponentsTurn',
            passive: true,
            actions: [
              {
                type: 'grantTargetingProtection',
                target: 'all',
                restrictions: { name: 'SampleBR SampleBS' },
                protections: [
                  { actions: ['all'], sourceOwner: 'opponent', enforcement: { mode: 'block' } },
                ],
              },
            ],
          },
        ],
      }),
      createTestCard({
        gameCardId: 'protected-fixtureBK',
        name: 'SampleBR SampleBS',
        type: 'character',
      }),
      createTestCard({
        gameCardId: 'safe-ally',
        name: 'Safe Ally',
        type: 'character',
      }),
    ];

    const action: TestAction = {
      type: 'switchState',
      target: 'opponentChoice',
      state: 'resting',
      restrictions: {
        zones: ['frontLine'],
        type: 'character',
      },
    };

    const targets = getValidTargetsForAction(G, action, '0', 'opponent-source');
    expect(targets).toContain('safe-ally');
    expect(targets).toContain('fixtureDR');
    expect(targets).not.toContain('protected-fixtureBK');
  });

  it('should expose opponent life cards for interactive reveal actions', () => {
    const G = createTestGameState();
    G.playerField.life = [createTestCard({ gameCardId: 'self-life', visibility: 'hidden' })];
    G.playerTwoField.life = [
      createTestCard({ gameCardId: 'opp-life-1', visibility: 'hidden' }),
      createTestCard({ gameCardId: 'opp-life-2', visibility: 'public' }),
    ];

    const action: TestAction = {
      type: 'reveal',
      target: 'opponentDecision',
      sourceZone: 'life',
      restrictions: {
        zones: ['life'],
        targetField: 'opponent',
      },
    };

    const targets = getValidTargetsForAction(G, action, '0', 'source-card');
    expect(targets).toEqual(['opp-life-1', 'opp-life-2']);
    expect(targets).not.toContain('self-life');
  });

  it('allows choosing a return-immune card and blocks only the protected destination', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card', name: 'Source' });
    const protectedTarget = createTestCard({
      gameCardId: 'protected-target',
      name: 'Protected Target',
      abilities: [
        {
          id: 'hand-protection',
          timing: 'continuous',
          passive: true,
          protection: [
            {
              actions: ['moveToZone'],
              destinationZone: 'hand',
              sourceOwner: 'any',
              enforcement: { mode: 'block' },
            },
          ],
          actions: [],
        },
      ],
    });
    const otherTarget = createTestCard({ gameCardId: 'other-target', name: 'Other Target' });

    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [protectedTarget, otherTarget];

    const bounceAction: TestAction = {
      type: 'moveToZone',
      target: 'opponentChoice',
      destinationZone: 'hand',
    };
    const sidelineAction: TestAction = {
      ...bounceAction,
      destinationZone: 'sidelined',
    };

    expect(getValidTargetsForAction(G, bounceAction, '0', 'source-card')).toEqual([
      'protected-target',
      'other-target',
    ]);
    expect(isTargetProtected(G, protectedTarget, 'source-card', '0', 'moveToZone', 'hand')).toBe(
      true,
    );
    expect(
      isTargetProtected(G, protectedTarget, 'source-card', '0', 'moveToZone', 'sidelined'),
    ).toBe(false);
    expect(getValidTargetsForAction(G, sidelineAction, '0', 'source-card')).toEqual([
      'protected-target',
      'other-target',
    ]);
  });

  it('should treat choose protection as protecting against concrete choice actions', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card', name: 'Source' });
    const protectedTarget = createTestCard({
      gameCardId: 'protected-target',
      name: 'Protected Target',
      abilities: [
        {
          id: 'choose-protection',
          timing: 'continuous',
          passive: true,
          actions: [],
          protection: [
            {
              sources: ['ability'],
              actions: ['choose'],
              sourceOwner: 'opponent',
            },
          ],
        },
      ],
    });
    const otherTarget = createTestCard({ gameCardId: 'other-target', name: 'Other Target' });

    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [protectedTarget, otherTarget];

    const action: TestAction = {
      type: 'sideline',
      target: 'opponentChoice',
      restrictions: { zones: ['frontLine'] },
    };

    expect(getValidTargetsForAction(G, action, '0', 'source-card')).toEqual(['other-target']);
  });

  it('should default omitted ProtectionRule actions to choose during target discovery', () => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source-card', name: 'Source' });
    const protectedTarget = createTestCard({
      gameCardId: 'protected-target',
      name: 'Protected Target',
      abilities: [
        {
          id: 'default-choose-protection',
          timing: 'continuous',
          passive: true,
          actions: [],
          protection: [
            {
              sources: ['ability'],
              sourceOwner: 'opponent',
            },
          ],
        },
      ],
    });
    const otherTarget = createTestCard({ gameCardId: 'other-target', name: 'Other Target' });

    G.playerField.frontLine = [source];
    G.playerTwoField.frontLine = [protectedTarget, otherTarget];

    const action: TestAction = {
      type: 'modifyBP',
      target: 'opponentChoice',
      amount: -1000,
      restrictions: { zones: ['frontLine'] },
    };

    expect(getValidTargetsForAction(G, action, '0', 'source-card')).toEqual(['other-target']);
  });

  it('should narrow shared-current-BP selections after the first target', () => {
    const G = createTestGameState();
    G.playerTwoField.frontLine = [
      createTestCard({ gameCardId: 'low-1000-a', type: 'character', power: 1000 }),
      createTestCard({ gameCardId: 'low-1000-b', type: 'character', power: 1000 }),
      createTestCard({ gameCardId: 'low-2000', type: 'character', power: 2000 }),
      createTestCard({ gameCardId: 'high-3000', type: 'character', power: 3000 }),
    ];

    expect(getValidTargetsForAction(G, sameBpAction, '0', 'source-card')).toEqual([
      'low-1000-a',
      'low-1000-b',
      'low-2000',
    ]);
    expect(
      getValidTargetsForAction(
        G,
        { ...sameBpAction, chosenTargets: ['low-1000-a'] },
        '0',
        'source-card',
      ),
    ).toEqual(['low-1000-b']);
  });

  it('should use current BP for shared-current-BP selections', () => {
    const G = createTestGameState();
    G.playerTwoField.frontLine = [
      createTestCard({
        gameCardId: 'base-3000-current-2000-a',
        type: 'character',
        power: 3000,
        tempBP: -1000,
      }),
      createTestCard({
        gameCardId: 'base-3000-current-2000-b',
        type: 'character',
        power: 3000,
        tempBP: -1000,
      }),
      createTestCard({
        gameCardId: 'base-2000-current-3000',
        type: 'character',
        power: 2000,
        tempBP: 1000,
      }),
    ];

    expect(getValidTargetsForAction(G, sameBpAction, '0', 'source-card')).toEqual([
      'base-3000-current-2000-a',
      'base-3000-current-2000-b',
    ]);
    expect(
      getValidTargetsForAction(
        G,
        { ...sameBpAction, chosenTargets: ['base-3000-current-2000-a'] },
        '0',
        'source-card',
      ),
    ).toEqual(['base-3000-current-2000-b']);
  });

  it('does not offer prohibited field-entry cards as moveToZone targets', () => {
    const G = createTestGameState();
    const prohibited = createTestCard({
      gameCardId: 'no-energy-target',
      prohibitedFieldEntryZones: ['energyLine'],
    });
    const legal = createTestCard({ gameCardId: 'legal-target' });
    G.playerField.frontLine = [prohibited, legal];

    const action: TestAction = {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'energyLine',
      restrictions: { zones: ['frontLine'], targetField: 'self' },
    };

    expect(getValidTargetsForAction(G, action, '0', 'source-card')).toEqual(['legal-target']);
  });

  it('resolves otherLine before offering moveToZone targets', () => {
    const G = createTestGameState();
    const prohibited = createTestCard({
      gameCardId: 'no-energy-other-line-target',
      prohibitedFieldEntryZones: ['energyLine'],
    });
    const legal = createTestCard({ gameCardId: 'energy-other-line-target' });
    G.playerField.frontLine = [prohibited];
    G.playerField.energyLine = [legal];

    const frontToOtherLine: TestAction = {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'otherLine',
      restrictions: { zones: ['frontLine'], targetField: 'self' },
    };
    const energyToOtherLine: TestAction = {
      ...frontToOtherLine,
      restrictions: { zones: ['energyLine'], targetField: 'self' },
    };

    expect(getValidTargetsForAction(G, frontToOtherLine, '0', 'source-card')).toEqual([]);
    expect(getValidTargetsForAction(G, energyToOtherLine, '0', 'source-card')).toEqual([
      'energy-other-line-target',
    ]);
  });
});

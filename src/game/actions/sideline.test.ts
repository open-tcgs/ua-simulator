import { describe, expect, it } from 'vitest';
import { ProtectionRule, SidelineAction } from '@core-types';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../test/factories';
import { sidelineHandler } from './sideline';
import { getCompletedResultCardIds, getSavedActionResult } from './saveActionResult';

describe('sidelineHandler', () => {
  it.each(['opponentDecision', 'opponentChoice'] as const)(
    'applies choose protection based on who selected the sideline target (%s)',
    (target) => {
      const G = createTestGameState({
        playerTwoField: createTestField({
          frontLine: (['choose', 'sideline'] as const).map((action) =>
            createTestCard({
              gameCardId: action,
              abilities: [
                createTestAbility({
                  timing: 'continuous',
                  protection: [
                    { actions: [action], sources: ['ability'], sourceOwner: 'opponent' },
                  ],
                }),
              ],
            }),
          ),
        }),
      });
      const action: SidelineAction = {
        type: 'sideline',
        target,
        chosenTargets: ['choose', 'sideline'],
      };

      const expected = target === 'opponentDecision' ? ['choose'] : [];
      expect(sidelineHandler(G, action, 'source', '0', 0)).toBe(expected.length);
      expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual(expected);
    },
  );

  it.each([true, false])(
    'evaluates conditional caps with explicit execution context, applies=%s',
    (applies) => {
      const G = createTestGameState({
        playerField: createTestField({
          frontLine: [
            createTestCard({ gameCardId: 'first', power: 4000 }),
            createTestCard({ gameCardId: 'second', power: 4000 }),
          ],
        }),
      });
      const action: SidelineAction = {
        type: 'sideline',
        target: 'opponentChoice',
        chosenTargets: ['first', 'second'],
        conditionalRestrictions: [
          {
            conditions: [{ type: applies ? 'duringYourTurn' : 'duringOpponentsTurn' }],
            restrictions: { selectionStatSumMax: { stat: 'currentBp', value: 6000 } },
          },
        ],
      };
      expect(
        sidelineHandler(G, action, 'source', '1', 0, {
          triggerContext: { playerId: '1', turnPlayerId: '1' },
        }),
      ).toBe(applies ? 0 : 2);
      expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual(
        applies ? ['first', 'second'] : [],
      );
      expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(
        applies ? [] : ['first', 'second'],
      );
    },
  );

  it('evaluates a conditional cap before replacing the saved result used by its condition', () => {
    const G = createTestGameState({
      playerTwoField: createTestField({
        frontLine: [
          createTestCard({ gameCardId: 'first', power: 4000 }),
          createTestCard({ gameCardId: 'second', power: 4000 }),
        ],
      }),
      activeResolution: { savedActionResults: { reused: ['earlier'] } },
    });
    expect(
      sidelineHandler(
        G,
        {
          type: 'sideline',
          target: 'opponentChoice',
          chosenTargets: ['first', 'second'],
          saveResultAs: 'reused',
          conditionalRestrictions: [
            {
              conditions: [
                { type: 'savedResultCount', resultKey: 'reused', operator: '==', value: 1 },
              ],
              restrictions: { selectionStatSumMax: { stat: 'currentBp', value: 6000 } },
            },
          ],
        },
        'source',
        '0',
        0,
      ),
    ).toBe(0);
    expect(getSavedActionResult(G, 'reused')).toEqual([]);
    expect(G.playerTwoField.frontLine).toHaveLength(2);
    expect(G.playerTwoField.sidelined).toEqual([]);
  });

  it('replaces an earlier saved result with an empty result when the next group exceeds its cap', () => {
    const G = createTestGameState({
      playerTwoField: createTestField({
        frontLine: [
          createTestCard({ gameCardId: 'earlier', power: 1000 }),
          createTestCard({ gameCardId: 'first', power: 4000 }),
          createTestCard({ gameCardId: 'second', power: 4000 }),
        ],
      }),
      activeResolution: { sourceCardId: 'source', playerId: '0' },
    });
    const action: SidelineAction = {
      type: 'sideline',
      target: 'opponentChoice',
      chosenTargets: ['earlier'],
      saveResultAs: 'reused',
      restrictions: { selectionStatSumMax: { stat: 'currentBp', value: 6000 } },
    };
    expect(sidelineHandler(G, action, 'source', '0', 0)).toBe(1);
    expect(getSavedActionResult(G, 'reused')).toEqual(['earlier']);
    expect(getCompletedResultCardIds(G, 'reused')).toEqual(['earlier']);

    expect(
      sidelineHandler(G, { ...action, chosenTargets: ['first', 'second'] }, 'source', '0', 0),
    ).toBe(0);
    expect(getSavedActionResult(G, 'reused')).toEqual([]);
    expect(getCompletedResultCardIds(G, 'reused')).toEqual([]);
    expect(G.activeResolution?.completedActionResults?.reused).toEqual({
      kind: 'sideline',
      entries: [],
    });
    expect(G.playerTwoField.frontLine.map((card) => card.gameCardId)).toEqual(['first', 'second']);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual(['earlier']);
  });

  it('rejects the whole chosen group when current BP exceeds the cap at execution', () => {
    const first = createTestCard({ gameCardId: 'first', power: 3000 });
    const second = createTestCard({ gameCardId: 'second', power: 3000, tempBP: 500 });
    const G = createTestGameState({
      playerTwoField: createTestField({ frontLine: [first, second] }),
    });
    const action: SidelineAction = {
      type: 'sideline',
      target: 'opponentChoice',
      chosenTargets: ['first', 'second'],
      restrictions: { selectionStatSumMax: { stat: 'currentBp', value: 6000 } },
    };
    expect(sidelineHandler(G, action, 'source', '0', 0)).toBe(0);
    expect(G.playerTwoField.frontLine.map((card) => card.gameCardId)).toEqual(['first', 'second']);
    expect(G.playerTwoField.sidelined).toEqual([]);
  });
  it('allows opponentAll sideline through choose-only protection but blocks targeted sideline', () => {
    const protectedCard = createTestCard({
      gameCardId: 'protected',
      abilities: [
        createTestAbility({
          id: 'choose-protection',
          protection: [
            { actions: ['choose'], sourceOwner: 'opponent', enforcement: { mode: 'block' } },
          ],
        }),
      ],
    });
    const otherCard = createTestCard({ gameCardId: 'other' });
    const source = createTestCard({ gameCardId: 'source' });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [source] }),
      playerTwoField: createTestField({ frontLine: [protectedCard, otherCard] }),
    });

    const targeted: SidelineAction = {
      type: 'sideline',
      target: 'choice',
      chosenTargets: ['protected'],
      saveResultAs: 'targeted',
    };
    expect(sidelineHandler(G, targeted, 'source', '0', 0)).toBe(0);
    expect(G.playerTwoField.frontLine[0]?.gameCardId).toBe('protected');

    const area: SidelineAction = {
      type: 'sideline',
      target: 'opponentAll',
      restrictions: { type: 'character', zones: ['frontLine'] },
      saveResultAs: 'area',
    };
    expect(sidelineHandler(G, area, 'source', '0', 0)).toBe(2);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual([
      'protected',
      'other',
    ]);
  });

  it('saves only cards actually moved by a sideline action', () => {
    const first = createTestCard({ gameCardId: 'first', type: 'character' });
    const second = createTestCard({ gameCardId: 'second', type: 'character' });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [first, second],
      }),
      activeResolution: {
        sourceCardId: 'source',
        playerId: '0',
        ability: createTestAbility({ actions: [] }),
      },
    });

    const action: SidelineAction = {
      type: 'sideline',
      target: 'choice',
      chosenTargets: ['first', 'second'],
      saveResultAs: 'sidelined-by-action',
    };

    expect(sidelineHandler(G, action, 'source', '0', 0)).toBe(2);
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual(['first', 'second']);
    expect(G.activeResolution?.savedActionResults?.['sidelined-by-action']).toEqual([
      'first',
      'second',
    ]);

    const moveEvents = G.turnHistory.events.filter((event) => event.type === 'movedToZone');
    expect(moveEvents).toHaveLength(2);
    expect(moveEvents.map((event) => event.zoneChangeCause)).toEqual([
      expect.objectContaining({
        category: 'ability',
        kind: 'directSideline',
        sourceCardId: 'source',
        movementBatchId: expect.any(String),
      }),
      expect.objectContaining({
        category: 'ability',
        kind: 'directSideline',
        sourceCardId: 'source',
        movementBatchId: expect.any(String),
      }),
    ]);
    expect(moveEvents[0].zoneChangeCause?.movementBatchId).toBe(
      moveEvents[1].zoneChangeCause?.movementBatchId,
    );
  });

  it('does not save protected targets that were selected but not sidelined', () => {
    const protection = [
      { actions: ['sideline'], sourceOwner: 'any', enforcement: { mode: 'block' } },
    ] as ProtectionRule[];
    const protectedTarget = createTestCard({
      gameCardId: 'protected',
      type: 'character',
      tempAbilities: [
        createTestAbility({
          id: 'protection',
          timing: 'continuous',
          protection,
          actions: [],
        }),
      ],
    });
    const movedTarget = createTestCard({ gameCardId: 'moved', type: 'character' });
    const G = createTestGameState({
      playerTwoField: createTestField({
        frontLine: [protectedTarget, movedTarget],
      }),
      activeResolution: {
        sourceCardId: 'source',
        playerId: '0',
        ability: createTestAbility({ actions: [] }),
      },
    });

    const action: SidelineAction = {
      type: 'sideline',
      target: 'opponentChoice',
      chosenTargets: ['protected', 'moved'],
      saveResultAs: 'sidelined-by-action',
    };

    expect(sidelineHandler(G, action, 'source', '0', 0)).toBe(1);
    expect(G.playerTwoField.frontLine.map((card) => card.gameCardId)).toContain('protected');
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual(['moved']);
    expect(G.activeResolution?.savedActionResults?.['sidelined-by-action']).toEqual(['moved']);
  });

  it('writes an empty saved result when no selected cards are moved', () => {
    const G = createTestGameState({
      activeResolution: {
        sourceCardId: 'source',
        playerId: '0',
        ability: createTestAbility({ actions: [] }),
      },
    });

    const action: SidelineAction = {
      type: 'sideline',
      target: 'choice',
      chosenTargets: [],
      saveResultAs: 'sidelined-by-action',
    };

    expect(sidelineHandler(G, action, 'source', '0', 0)).toBe(0);
    expect(G.activeResolution?.savedActionResults?.['sidelined-by-action']).toEqual([]);
  });

  it('does not count or save life cards blocked by an own-ability movement lock', () => {
    const lifeCard = createTestCard({ gameCardId: 'locked-life' });
    const G = createTestGameState({
      activeResolution: {
        sourceCardId: 'source',
        playerId: '0',
        ability: createTestAbility({ actions: [] }),
      },
    });
    G.playerField.life.push(lifeCard);
    G.fieldEffects.push({
      type: 'movementRestriction',
      sourceZone: 'life',
      destinationZone: 'sidelined',
      targetPlayer: 'self',
      sourceCardId: 'lock-source',
      playerId: '0',
      scope: 'ownAbility',
      duration: 'turn',
    });

    expect(
      sidelineHandler(
        G,
        {
          type: 'sideline',
          target: 'choice',
          chosenTargets: [lifeCard.gameCardId],
          saveResultAs: 'blocked-life',
        },
        'source',
        '0',
        0,
      ),
    ).toBe(0);
    expect(G.playerField.life).toContain(lifeCard);
    expect(G.playerField.sidelined).toHaveLength(0);
    expect(G.activeResolution?.savedActionResults?.['blocked-life']).toEqual([]);
  });

  it('redirects Special trigger sideline of a protected target to the trigger card owner hand', () => {
    const fixtureAR = createTestCard({
      gameCardId: 'fixtureAR-protected',
      name: 'SampleAW SampleAX (SampleAY)',
      tempAbilities: [
        createTestAbility({
          id: 'special-redirect',
          timing: 'continuous',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'specialTriggerHandRedirect',
            },
          ],
        }),
      ],
    });
    const special = createTestCard({
      gameCardId: 'special-trigger',
      name: 'Special Trigger',
      type: 'event',
      abilities: [
        createTestAbility({
          id: 'special-trigger-ability',
          timing: 'onTrigger',
          triggerType: 'special',
          actions: [],
        }),
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [fixtureAR],
      }),
      playerTwoField: createTestField(),
      resolution: [special],
      activeResolution: {
        sourceCardId: 'special-trigger',
        playerId: '1',
        ability: special.abilities[0],
      },
    });

    const action: SidelineAction = {
      type: 'sideline',
      target: 'choice',
      chosenTargets: ['fixtureAR-protected'],
    };

    expect(sidelineHandler(G, action, 'special-trigger', '1', 0)).toBe(0);
    expect(G.playerField.frontLine.map((card) => card.gameCardId)).toContain('fixtureAR-protected');
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).not.toContain('fixtureAR-protected');
    expect(G.playerTwoField.hand.map((card) => card.gameCardId)).toContain('special-trigger');
    expect(G.resolution.map((card) => card.gameCardId)).not.toContain('special-trigger');
  });
});

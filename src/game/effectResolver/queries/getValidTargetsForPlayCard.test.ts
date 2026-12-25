import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { getValidTargetsForAction } from './getValidTargetsForAction';

describe('getValidTargetsForAction - playCard', () => {
  type TestAction = Parameters<typeof getValidTargetsForAction>[1];

  it('searches the action-level hand zone', () => {
    const G = createTestGameState();
    G.playerField.hand = [createTestCard({ gameCardId: 'hand-1', color: 'green' })];

    const action: TestAction = {
      type: 'playCard',
      target: 'choice',
      zones: ['hand'],
    };

    expect(getValidTargetsForAction(G, action, '0')).toContain('hand-1');
  });

  it('searches the action-level sidelined zone', () => {
    const G = createTestGameState();
    G.playerField.sidelined = [createTestCard({ gameCardId: 'side-1', color: 'purple' })];

    const action: TestAction = {
      type: 'playCard',
      target: 'choice',
      zones: ['sidelined'],
    };

    expect(getValidTargetsForAction(G, action, '0')).toContain('side-1');
  });

  it('can search multiple source zones', () => {
    const G = createTestGameState();
    G.playerField.hand = [createTestCard({ gameCardId: 'hand-2', color: 'green' })];
    G.playerField.sidelined = [createTestCard({ gameCardId: 'side-2', color: 'green' })];

    const action: TestAction = {
      type: 'playCard',
      target: 'choice',
      zones: ['hand', 'sidelined'],
      restrictions: { color: ['green'] },
    };

    const targets = getValidTargetsForAction(G, action, '0');

    expect(targets).toContain('hand-2');
    expect(targets).toContain('side-2');
  });

  it('uses restrictions as eligibility filters on top of zones', () => {
    const G = createTestGameState();
    G.playerField.hand = [
      createTestCard({ gameCardId: 'green-1', color: 'green' }),
      createTestCard({ gameCardId: 'purple-1', color: 'purple' }),
    ];

    const action: TestAction = {
      type: 'playCard',
      target: 'choice',
      zones: ['hand'],
      restrictions: { color: ['green'] },
    };

    const targets = getValidTargetsForAction(G, action, '0');

    expect(targets).toContain('green-1');
    expect(targets).not.toContain('purple-1');
  });

  it('counts passive AP reductions toward effect-play eligibility without applying field discounts', () => {
    const G = createTestGameState({
      fieldEffects: [
        {
          type: 'playCostReduction',
          playerId: '0',
          sourceCardId: 'discount-source',
          reduction: { ap: 1 },
          restrictions: { cardId: 'printed-two-ap' },
          duration: 'turn',
        },
      ],
    });
    G.playerField.hand = [
      createTestCard({
        gameCardId: 'reduced',
        apCost: 2,
        abilities: [
          {
            id: 'reduce-ap-in-hand',
            timing: 'continuous',
            conditions: [{ type: 'zoneCheck', value: 'hand' }],
            actions: [{ type: 'reducePlayCost', reduction: { ap: 1 } }],
          },
        ],
      }),
      createTestCard({ gameCardId: 'printed-two-ap', apCost: 2 }),
    ];

    const action: TestAction = {
      type: 'playCard',
      target: 'choice',
      zones: ['hand'],
      restrictions: { apMin: 1, apMax: 1 },
    };

    expect(getValidTargetsForAction(G, action, '0')).toEqual(['reduced']);
  });

  it('limits saved-result play targets to the unconsumed saved ids', () => {
    const G = createTestGameState({
      activeResolution: {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        savedActionResults: {
          chosen: ['saved-1', 'saved-2', 'saved-3'],
        },
        consumedSavedActionResults: {
          chosen: ['saved-2'],
        },
      },
    });
    G.playerField.sidelined = [
      createTestCard({ gameCardId: 'saved-1', name: 'SampleAA' }),
      createTestCard({ gameCardId: 'saved-2', name: 'SampleEW' }),
      createTestCard({ gameCardId: 'saved-3', name: 'SampleCD' }),
      createTestCard({ gameCardId: 'unselected', name: 'SampleEG' }),
    ];

    const action: TestAction = {
      type: 'playCard',
      target: 'savedResult',
      resultKey: 'chosen',
      restrictions: { zones: ['sidelined'] },
    };

    expect(getValidTargetsForAction(G, action, '0')).toEqual(['saved-1', 'saved-3']);
  });
});

import { describe, it, expect } from 'vitest';
import { resolveCombatTriggers } from './resolveCombatTriggers';
import { createTestCard, createTestField, createTestGameState } from '../../../test/factories';

describe('resolveCombatTriggers', () => {
  it('should resolve triggers when not needing ordering', () => {
    const G = createTestGameState({
      pendingAbilities: [],
      triggerBuffer: [],
      playerField: {
        frontLine: [],
        energyLine: [],
        hand: [],
        sidelined: [],
        deck: [],
        removal: [],
        life: [],
        apLine: [],
        energyAvailable: 0,
        apAvailable: 0,
      },
      playerTwoField: {
        frontLine: [],
        energyLine: [],
        hand: [],
        sidelined: [],
        deck: [],
        removal: [],
        life: [],
        apLine: [],
        energyAvailable: 0,
        apAvailable: 0,
      },
    });

    // Mock commitTriggers and resolvePendingAbilityQueue implicitly by state
    const result = resolveCombatTriggers(G, '0');
    expect(result.status).toBe('COMPLETE');
  });

  it('should enter orderTriggers stage if commitTriggers says so', () => {
    const G = createTestGameState({
      pendingAbilities: [],
      triggerBuffer: [
        {
          playerId: '0',
          ability: { id: '1', actions: [], timing: 'onCombatPhaseEnd' },
          sourceCardId: '1',
        },
        {
          playerId: '0',
          ability: { id: '2', optional: true, actions: [], timing: 'onCombatPhaseEnd' },
          sourceCardId: '2',
        },
      ],
      playerField: {
        frontLine: [],
        energyLine: [],
        hand: [],
        sidelined: [],
        deck: [],
        removal: [],
        life: [],
        apLine: [],
        energyAvailable: 0,
        apAvailable: 0,
      },
      playerTwoField: {
        frontLine: [],
        energyLine: [],
        hand: [],
        sidelined: [],
        deck: [],
        removal: [],
        life: [],
        apLine: [],
        energyAvailable: 0,
        apAvailable: 0,
      },
    });

    const result = resolveCombatTriggers(G, '0');
    expect(result.status).toBe('WAITING_FOR_INPUT');
    expect(result.stage).toBe('orderTriggers');
    expect(G.stage).toBe('orderTriggers');
  });

  it('should stop on interactive hand cost before exposing follow-up onAttack targets', () => {
    const G = createTestGameState({
      triggerBuffer: [
        {
          playerId: '0',
          sourceCardId: 'fixtureCR-057',
          ability: {
            id: 'fixtureCR-057-on-attack',
            timing: 'onAttack',
            optional: true,
            cost: { placeFromHandToSideline: true },
            actions: [
              {
                type: 'playCard',
                target: 'choice',
                playState: 'resting',
                zones: ['sidelined'],
                restrictions: {
                  name: 'Pilot One',
                  color: ['purple'],
                  energyMax: 3,
                  apMax: 1,
                },
              },
            ],
          },
        },
      ],
      playerField: createTestField({
        hand: [
          createTestCard({
            gameCardId: 'hand-cost',
            type: 'character',
            name: 'SampleDD SampleDE SampleDF',
          }),
        ],
        sidelined: [
          createTestCard({
            gameCardId: 'fixtureET-sideline',
            type: 'character',
            name: 'Pilot One',
            color: 'purple',
            requiredEnergy: 3,
            apCost: 1,
          }),
        ],
      }),
    });

    const result = resolveCombatTriggers(G, '0');

    expect(result.status).toBe('WAITING_FOR_INPUT');
    expect(result.stage).toBe('pickAbilityTarget');
    expect(G.activeResolution?.isPayingCost).toBe(true);
    expect(G.activeResolution?.validTargets).toEqual(['hand-cost']);
  });
});

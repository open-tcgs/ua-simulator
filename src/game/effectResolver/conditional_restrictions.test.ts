import { Card, GameState, Zones } from '@core-types';
import { describe, test, expect, beforeEach } from 'vitest';
import { createSidelineAbility } from '../abilities';
import { createTestCard, createTestGameState } from '../test/factories';
import { getValidTargetsForAction } from '../effectResolver';

describe('Conditional Restrictions Logic', () => {
  let G: GameState;
  const playerId = '0';

  beforeEach(() => {
    G = createTestGameState();
    G.playerField.frontLine = [];
    G.playerTwoField.frontLine = [];
  });

  const createMockCard = (id: string, name: string, power: number): Card =>
    createTestCard({
      gameCardId: id,
      name,
      power,
      cardNumber: `TEST-${id}`,
    });

  test('should use base bpMax when condition is not met', () => {
    const action = {
      type: 'sideline' as const,
      target: 'opponentChoice' as const,
      restrictions: {
        zones: ['frontLine'] as Zones[],
        bpMax: 3000,
      },
      conditionalRestrictions: [
        {
          conditions: [
            {
              type: 'cardExists' as const,
              targetCardName: 'Link Bot',
            },
          ],
          restrictions: {
            bpMax: 6000,
          },
        },
      ],
    };

    // Opponent has a 4000 BP card
    const targetCard = createMockCard('opp-1', 'Enemy', 4000);
    G.playerTwoField.frontLine = [targetCard];

    // Player does NOT have "Link Bot"
    G.playerField.frontLine = [createMockCard('p0-1', 'Other Bot', 1000)];

    const targets = getValidTargetsForAction(G, action, playerId);
    expect(targets).not.toContain('opp-1');
  });

  test('should use boosted bpMax when condition is met', () => {
    const action = {
      type: 'sideline' as const,
      target: 'opponentChoice' as const,
      restrictions: {
        zones: ['frontLine'] as Zones[],
        bpMax: 3000,
      },
      conditionalRestrictions: [
        {
          conditions: [
            {
              type: 'cardExists' as const,
              targetCardName: 'Link Bot',
            },
          ],
          restrictions: {
            bpMax: 6000,
          },
        },
      ],
    };

    // Opponent has a 4000 BP card
    const targetCard = createMockCard('opp-1', 'Enemy', 4000);
    G.playerTwoField.frontLine = [targetCard];

    // Player HAS "Link Bot"
    G.playerField.frontLine = [createMockCard('p0-1', 'Link Bot', 1000)];

    const targets = getValidTargetsForAction(G, action, playerId);
    expect(targets).toContain('opp-1');
  });

  test('createSidelineAbility factory should work correctly', () => {
    const ability = createSidelineAbility('test-card');
    const action = ability.actions[0];

    // Case 1: No Link Bot (Base BP 3000)
    G.playerField.frontLine = [];
    G.playerTwoField.frontLine = [createMockCard('opp-1', 'Enemy', 4000)];
    expect(getValidTargetsForAction(G, action, playerId)).not.toContain('opp-1');

    // Case 2: With Link Bot (Boosted BP 6000)
    G.playerField.frontLine = [createMockCard('p0-1', 'Link Bot', 1000)];
    expect(getValidTargetsForAction(G, action, playerId)).toContain('opp-1');

    // Case 3: Above boosted BP (7000)
    G.playerTwoField.frontLine = [createMockCard('opp-2', 'Boss', 7000)];
    expect(getValidTargetsForAction(G, action, playerId)).not.toContain('opp-2');
  });
});

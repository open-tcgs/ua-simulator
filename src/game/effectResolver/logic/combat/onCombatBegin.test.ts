import { describe, expect, it } from 'vitest';
import { moves } from '../../../moves/combat';
import { createTestCard, createTestField, createTestGameState } from '../../../test/factories';

describe('onCombatBegin combat flow', () => {
  it('resolves onCombatBegin before the attacker rests and stops combat if the attacker leaves play', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      restForDuration: 0,
      abilities: [
        {
          id: 'attacker-on-combat-begin-bounce',
          timing: 'onCombatBegin',
          conditions: [{ type: 'restCheck', value: 0 }],
          actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'hand' }],
        },
        {
          id: 'attacker-on-attack-draw',
          timing: 'onAttack',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });

    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [attacker],
        hand: [],
        deck: [createTestCard({ gameCardId: 'draw-after-attack' })],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'opponent-life' })],
      }),
    });

    const result = moves.startAttack(G, 0, '0');

    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['attacker']);
    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual(['draw-after-attack']);
    expect(G.pendingAbilities).toHaveLength(0);
    expect(G.combatState.attackerId).toBeNull();
  });

  it('still resolves onAttack after onCombatBegin finishes', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      restForDuration: 0,
      abilities: [
        {
          id: 'attacker-on-combat-begin-draw',
          timing: 'onCombatBegin',
          conditions: [{ type: 'restCheck', value: 0 }],
          actions: [{ type: 'draw', count: 1 }],
        },
        {
          id: 'attacker-on-attack-draw',
          timing: 'onAttack',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });

    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [attacker],
        hand: [],
        deck: [
          createTestCard({ gameCardId: 'deck-bottom' }),
          createTestCard({ gameCardId: 'deck-top' }),
        ],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'opponent-life' })],
      }),
    });

    const result = moves.startAttack(G, 0, '0');

    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['deck-top', 'deck-bottom']);
    expect(attacker.restForDuration).toBe(1);
    expect(G.pendingAbilities).toHaveLength(0);
    expect(G.combatState.phase).toBe('ATTACK_DECLARATION');
  });
});

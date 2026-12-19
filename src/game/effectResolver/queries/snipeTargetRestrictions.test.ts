import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { getLegalSnipeTargetIds, isLegalSnipeTarget } from './snipeTargetRestrictions';

describe('snipeTargetRestrictions', () => {
  it('filters targets using restrictions scoped to the attacking source', () => {
    const G = createTestGameState();
    const restrictedAttacker = createTestCard({ gameCardId: 'restricted-attacker' });
    const unrestrictedAttacker = createTestCard({ gameCardId: 'other-attacker' });
    const lowBpTarget = createTestCard({ gameCardId: 'low-bp-target', power: 2000 });
    const highBpTarget = createTestCard({ gameCardId: 'high-bp-target', power: 3000 });

    G.fieldEffects.push({
      type: 'snipeTargetRestriction',
      attackerCardIds: ['restricted-attacker'],
      restrictions: { bpMax: 2499 },
      sourceCardId: 'restricted-attacker',
      playerId: '0',
      duration: 'turn',
    });

    expect(isLegalSnipeTarget(G, lowBpTarget, restrictedAttacker, '0')).toBe(true);
    expect(isLegalSnipeTarget(G, highBpTarget, restrictedAttacker, '0')).toBe(false);
    expect(isLegalSnipeTarget(G, highBpTarget, unrestrictedAttacker, '0')).toBe(true);
  });

  it('returns only legal target ids for the current attacker', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'restricted-attacker' });
    const lowBpTarget = createTestCard({ gameCardId: 'low-bp-target', power: 2000 });
    const highBpTarget = createTestCard({ gameCardId: 'high-bp-target', power: 3000 });

    G.fieldEffects.push({
      type: 'snipeTargetRestriction',
      attackerCardIds: ['restricted-attacker'],
      restrictions: { bpMax: 2499 },
      sourceCardId: 'restricted-attacker',
      playerId: '0',
      duration: 'turn',
    });

    expect(getLegalSnipeTargetIds(G, attacker, '0', [lowBpTarget, highBpTarget])).toEqual([
      'low-bp-target',
    ]);
  });

  it.each(['granted', 'continuous'] as const)(
    'uses the attacker turn for current BP under %s restrictions before declaration',
    (restrictionKind) => {
      const G = createTestGameState();
      G.combatState.attackerId = null;
      const restrictions = { bpMax: 3999 };
      const attacker = createTestCard({
        gameCardId: 'attacker',
        abilities:
          restrictionKind === 'continuous'
            ? [
                {
                  id: 'static-snipe-limit',
                  timing: 'continuous',
                  snipeTargetRestrictions: restrictions,
                  actions: [],
                },
              ]
            : [],
      });
      const ownTurnTarget = createTestCard({
        gameCardId: 'own-turn-boost',
        power: 3500,
        abilities: [
          {
            id: 'own-turn-bp',
            timing: 'duringYourTurn',
            actions: [{ type: 'modifyBP', target: 'self', amount: 500 }],
          },
        ],
      });
      const opponentTurnTarget = createTestCard({
        gameCardId: 'opponent-turn-boost',
        power: 3500,
        abilities: [
          {
            id: 'opponent-turn-bp',
            timing: 'duringOpponentsTurn',
            actions: [{ type: 'modifyBP', target: 'self', amount: 500 }],
          },
        ],
      });
      const printed4000 = createTestCard({ gameCardId: 'printed-4000', power: 4000 });
      const targets = [ownTurnTarget, opponentTurnTarget, printed4000];
      G.playerField.frontLine = [attacker];
      G.playerTwoField.frontLine = targets;
      if (restrictionKind === 'granted') {
        G.fieldEffects.push({
          type: 'snipeTargetRestriction',
          attackerCardIds: ['attacker'],
          restrictions,
          sourceCardId: 'attacker',
          playerId: '0',
          duration: 'turn',
        });
      }

      expect(getLegalSnipeTargetIds(G, attacker, '0', targets)).toEqual(['own-turn-boost']);
      G.combatState.attackerId = '0';
      expect(getLegalSnipeTargetIds(G, attacker, '0', targets)).toEqual(['own-turn-boost']);
    },
  );
});

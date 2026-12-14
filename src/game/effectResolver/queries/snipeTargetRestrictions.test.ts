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
});

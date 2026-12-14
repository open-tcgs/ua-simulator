import { describe, it, expect } from 'vitest';
import { matchesRestrictions } from './matchesRestrictions';
import { createTestCard, createTestGameState } from '../../test/factories';
import { ProtectionRule } from '@core-types';

function createTargetWithProtection(protection: ProtectionRule[]) {
  return createTestCard({
    gameCardId: 'target',
    abilities: [
      {
        id: 'test-protection',
        timing: 'duringYourTurn',
        passive: true,
        protection,
        actions: [],
      },
    ],
  });
}

describe('matchesRestrictions', () => {
  it('should call checkCardMatch AND checkTargetingProtection', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([
      { actions: ['all'], sourceOwner: 'opponent', enforcement: { mode: 'block' } },
    ]);
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const ownCard = createTestCard({ gameCardId: 'own-card' });

    G.playerField.frontLine[0] = target;
    G.playerTwoField.frontLine[0] = attacker;
    G.playerField.frontLine[1] = ownCard;

    // 1. Matches attributes, but protected (attacker is on P2 field, target on P1) -> false
    expect(matchesRestrictions(target, {}, { G, sourceCardId: 'attacker', playerId: '1' })).toBe(
      false,
    );

    // 2. Matches attributes, not protected -> true
    expect(matchesRestrictions(target, {}, { G, sourceCardId: 'own-card', playerId: '0' })).toBe(
      true,
    );

    // 3. Does not match attributes -> false
    expect(
      matchesRestrictions(
        target,
        { color: ['red'] },
        { G, sourceCardId: 'own-card', playerId: '0' },
      ),
    ).toBe(false);
  });

  it('should skip protection check if flag is set', () => {
    const G = createTestGameState();
    const target = createTargetWithProtection([
      { actions: ['all'], sourceOwner: 'opponent', enforcement: { mode: 'block' } },
    ]);

    expect(
      matchesRestrictions(
        target,
        {},
        {
          G,
          sourceCardId: 'attacker',
          playerId: '1',
          skipProtectionCheck: true,
        },
      ),
    ).toBe(true);
  });
});

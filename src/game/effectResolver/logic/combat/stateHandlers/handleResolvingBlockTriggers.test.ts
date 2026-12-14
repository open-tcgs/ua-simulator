import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleResolvingBlockTriggers } from './handleResolvingBlockTriggers';
import { createTestGameState, createTestCard } from '../../../../test/factories';

vi.mock('../../triggerAbility', () => ({
  triggerAbilities: vi.fn(),
}));

import { triggerAbilities } from '../../triggerAbility';

describe('handleResolvingBlockTriggers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('triggers whenBlocking abilities if blocker exists and advances phase', () => {
    const G = createTestGameState();
    G.combatState.targetedPlayer = '1';
    G.combatState.blockerIndex = 0;

    const blockerCard = createTestCard({ gameCardId: 'blocker1' });
    const attackerCard = createTestCard({ gameCardId: 'attacker1' });
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.playerField.frontLine.push(attackerCard);
    G.playerTwoField.frontLine.push(blockerCard);

    handleResolvingBlockTriggers(G, '1', undefined);

    expect(triggerAbilities).toHaveBeenCalledWith(
      G,
      'whenBlocking',
      {
        playerId: '1',
        triggeringCardId: 'blocker1',
        blockerCardId: 'blocker1',
        attackerCardId: 'attacker1',
      },
      undefined,
      [],
      true,
    );
    expect(G.combatState.phase).toBe('RESOLVING_ATTACK_BLOCKED_TRIGGERS');
  });

  it('advances phase if blocker does not exist', () => {
    const G = createTestGameState();
    G.combatState.targetedPlayer = '1';
    G.combatState.blockerIndex = 0;
    // frontLine is empty

    handleResolvingBlockTriggers(G, '1');

    expect(triggerAbilities).not.toHaveBeenCalled();
    expect(G.combatState.phase).toBe('RESOLVING_ATTACK_BLOCKED_TRIGGERS');
  });
});

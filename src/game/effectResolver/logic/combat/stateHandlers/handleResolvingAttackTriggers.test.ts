import { describe, it, expect, vi } from 'vitest';
import { handleResolvingAttackTriggers } from './handleResolvingAttackTriggers';
import { createTestGameState, createTestCard } from '../../../../test/factories';
import { triggerAbilities } from '../../triggerAbility';

vi.mock('../../triggerAbility', () => ({
  triggerAbilities: vi.fn(),
}));

describe('handleResolvingAttackTriggers', () => {
  it('passes the attacker as both triggeringCardId and causeCardId for onAttack observers', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;

    const attacker = createTestCard({ gameCardId: 'attacker' });
    G.playerField.frontLine.push(attacker);

    handleResolvingAttackTriggers(G, '0');

    expect(triggerAbilities).toHaveBeenCalledWith(
      G,
      'onAttack',
      expect.objectContaining({
        playerId: '0',
        triggeringCardId: 'attacker',
        causeCardId: 'attacker',
      }),
      undefined,
      [],
      true,
    );
  });

  it('sets phase to SNIPE_TARGETING if attacker has snipe keyword and snipe was chosen', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackType = 'snipe';

    const card = createTestCard({ keywords: { snipe: { name: 'snipe', value: 1 } } });
    const target = createTestCard({ gameCardId: 'target1' });
    G.playerField.frontLine.push(card);
    G.playerTwoField.frontLine.push(target);

    handleResolvingAttackTriggers(G, '0');

    expect(G.combatState.phase).toBe('SNIPE_TARGETING');
    expect(G.combatState.validTargetIds).toEqual(['target1']);
  });

  it('sets phase to LIFE_TARGETING if attacker does not have snipe', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '1';
    G.combatState.attackerIndex = 0;

    const card = createTestCard({ keywords: {} });
    G.playerTwoField.frontLine.push(card);

    handleResolvingAttackTriggers(G, '1');

    expect(G.combatState.phase).toBe('LIFE_TARGETING');
  });

  it('keeps phase on LIFE_TARGETING if attacker has snipe but life attack was chosen', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackType = 'life';

    const card = createTestCard({ keywords: { snipe: { name: 'snipe', value: 1 } } });
    G.playerField.frontLine.push(card);

    handleResolvingAttackTriggers(G, '0');

    expect(G.combatState.phase).toBe('LIFE_TARGETING');
  });
});

import { beforeEach, describe, it, expect, vi } from 'vitest';
import { handleAttackDeclaration } from './handleAttackDeclaration';
import { createTestGameState, createTestTriggerBuffer } from '../../../../test/factories';

vi.mock('../resolveStartAttack', async () => {
  const actual =
    await vi.importActual<typeof import('../resolveStartAttack')>('../resolveStartAttack');
  return {
    ...actual,
    getAttackerCard: vi.fn(),
    resolveStartAttack: vi.fn(),
  };
});
import { resolveStartAttack, getAttackerCard } from '../resolveStartAttack';

vi.mock('../resolveCombatTriggers', () => ({
  resolveCombatTriggers: vi.fn(),
}));
import { resolveCombatTriggers } from '../resolveCombatTriggers';

vi.mock('../../triggerAbility', () => ({
  triggerAbilities: vi.fn(),
}));
import { triggerAbilities } from '../../triggerAbility';

describe('handleAttackDeclaration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispatches onCombatBegin before resolving the attacker', () => {
    const G = createTestGameState();
    G.combatState.phase = 'ATTACK_DECLARATION';
    vi.mocked(getAttackerCard).mockReturnValue({
      attacker: G.playerField.frontLine[0]!,
      attackerZone: 'frontLine',
    });
    vi.mocked(resolveStartAttack).mockReturnValue({
      success: true,
      skipTargeting: false,
      invalid: false,
    });

    handleAttackDeclaration(G, '0');

    expect(triggerAbilities).toHaveBeenCalledWith(
      G,
      'onCombatBegin',
      { playerId: '0' },
      undefined,
      [],
      true,
    );
    expect(resolveStartAttack).toHaveBeenCalledWith(G, '0');
    expect(G.combatState.phase).toBe('RESOLVING_ATTACK_TRIGGERS');
  });

  it('returns COMPLETE if resolveStartAttack is invalid', () => {
    const G = createTestGameState();
    G.combatState.phase = 'ATTACK_DECLARATION';
    vi.mocked(getAttackerCard).mockReturnValue({
      attacker: G.playerField.frontLine[0]!,
      attackerZone: 'frontLine',
    });
    vi.mocked(resolveStartAttack).mockReturnValue({ invalid: true });

    const result = handleAttackDeclaration(G, '0');
    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
    expect(G.combatState.phase).toBe('ATTACK_DECLARATION'); // reset by newCombatState()
  });

  it('returns WAITING_FOR_INPUT if triggers need input', () => {
    const G = createTestGameState();
    G.combatState.phase = 'ATTACK_DECLARATION';
    vi.mocked(getAttackerCard).mockReturnValue({
      attacker: G.playerField.frontLine[0]!,
      attackerZone: 'frontLine',
    });
    vi.mocked(triggerAbilities).mockImplementation(() => {
      G.triggerBuffer.push(createTestTriggerBuffer());
      return false;
    });
    vi.mocked(resolveCombatTriggers).mockReturnValue({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityChoice',
      playerId: '0',
    });

    const result = handleAttackDeclaration(G, '0');
    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityChoice',
      playerId: '0',
    });
    expect(resolveStartAttack).not.toHaveBeenCalled();
    expect(G.combatState.phase).toBe('RESOLVING_COMBAT_BEGIN_TRIGGERS');
  });

  it('advances to RESOLVING_ATTACK_TRIGGERS if no triggers or triggers resolved', () => {
    const G = createTestGameState();
    G.combatState.phase = 'ATTACK_DECLARATION';
    vi.mocked(getAttackerCard).mockReturnValue({
      attacker: G.playerField.frontLine[0]!,
      attackerZone: 'frontLine',
    });
    vi.mocked(resolveStartAttack).mockReturnValue({
      success: true,
      skipTargeting: false,
      invalid: false,
    });

    const result = handleAttackDeclaration(G, '1');
    expect(result).toBeUndefined();
    expect(G.combatState.phase).toBe('RESOLVING_ATTACK_TRIGGERS');
  });

  it('does not redispatch onCombatBegin after the combat-begin subphase', () => {
    const G = createTestGameState();
    G.combatState.phase = 'RESOLVING_COMBAT_BEGIN_TRIGGERS';
    vi.mocked(getAttackerCard).mockReturnValue({
      attacker: G.playerField.frontLine[0]!,
      attackerZone: 'frontLine',
    });
    vi.mocked(resolveStartAttack).mockReturnValue({
      success: true,
      skipTargeting: false,
      invalid: false,
    });

    handleAttackDeclaration(G, '0');

    expect(triggerAbilities).not.toHaveBeenCalled();
    expect(resolveStartAttack).toHaveBeenCalledWith(G, '0');
  });

  it('completes immediately when the attacker is gone before onCombatBegin dispatch', () => {
    const G = createTestGameState();
    G.combatState.phase = 'ATTACK_DECLARATION';
    vi.mocked(getAttackerCard).mockReturnValue(null);

    const result = handleAttackDeclaration(G, '0');

    expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
    expect(triggerAbilities).not.toHaveBeenCalled();
    expect(resolveStartAttack).not.toHaveBeenCalled();
  });
});

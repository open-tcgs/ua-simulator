import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createTestGameState } from '../../../test/factories';
import { resolveCombatState } from './resolveCombatState';

const mocks = vi.hoisted(() => ({
  handleAttackDeclaration: vi.fn(),
  handleResolvingAttackTriggers: vi.fn(),
  handleLifeTargeting: vi.fn(),
  handleUnblockedLifeTargeting: vi.fn(),
  handleSnipeTargeting: vi.fn(),
  handleBlockDeclaration: vi.fn(),
  handleResolvingBlockTriggers: vi.fn(),
  handleResolvingAttackBlockedTriggers: vi.fn(),
  handleResolvingAttackUnblockedTriggers: vi.fn(),
  handleImpactLifeTargeting: vi.fn(),
  handleBattleResolution: vi.fn(),
  handleResolvingAttackWinTriggers: vi.fn(),
  handleDamageResolution: vi.fn(),
  handleResolvingEndTriggers: vi.fn(),
  handleResolvingLifeTriggers: vi.fn(),
  handleCombatEnd: vi.fn(),
  resolveCombatTriggers: vi.fn(),
}));

vi.mock('./stateHandlers', () => ({
  handleAttackDeclaration: mocks.handleAttackDeclaration,
  handleResolvingAttackTriggers: mocks.handleResolvingAttackTriggers,
  handleLifeTargeting: mocks.handleLifeTargeting,
  handleUnblockedLifeTargeting: mocks.handleUnblockedLifeTargeting,
  handleSnipeTargeting: mocks.handleSnipeTargeting,
  handleBlockDeclaration: mocks.handleBlockDeclaration,
  handleResolvingBlockTriggers: mocks.handleResolvingBlockTriggers,
  handleResolvingAttackBlockedTriggers: mocks.handleResolvingAttackBlockedTriggers,
  handleResolvingAttackUnblockedTriggers: mocks.handleResolvingAttackUnblockedTriggers,
  handleImpactLifeTargeting: mocks.handleImpactLifeTargeting,
  handleBattleResolution: mocks.handleBattleResolution,
  handleResolvingAttackWinTriggers: mocks.handleResolvingAttackWinTriggers,
  handleDamageResolution: mocks.handleDamageResolution,
  handleResolvingEndTriggers: mocks.handleResolvingEndTriggers,
  handleResolvingLifeTriggers: mocks.handleResolvingLifeTriggers,
  handleCombatEnd: mocks.handleCombatEnd,
}));

vi.mock('./resolveCombatTriggers', () => ({
  resolveCombatTriggers: mocks.resolveCombatTriggers,
}));

describe('resolveCombatState', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['onAttackEnd', '1'],
    ['onBattleWin', '0'],
  ] as const)(
    'uses the expected trigger priority for %s after defender input',
    (timing, priority) => {
      const G = createTestGameState({
        combatState: {
          phase: 'BATTLE_RESOLUTION',
          attackerIndex: 0,
          attackerId: '0',
          blockerIndex: 0,
          targetedLife: [],
          lifeToTarget: 0,
          targetedPlayer: '1',
          snipeTargetIndex: null,
        },
        triggerBuffer: [],
        pendingAbilities: [],
      });

      mocks.handleBattleResolution.mockImplementation((state) => {
        state.triggerBuffer.push({
          ability: {
            id: 'buffered-ability',
            timing,
            actions: [],
          },
          sourceCardId: 'blocker',
          playerId: '1',
          context: { playerId: '1' },
          costPaid: true,
        });
        return { status: 'COMPLETE', playerId: '0' };
      });

      mocks.resolveCombatTriggers.mockImplementation((state) => {
        state.triggerBuffer = [];
        state.combatState.phase = 'COMBAT_END';
        return { status: 'COMPLETE', playerId: '0' };
      });

      mocks.handleCombatEnd.mockReturnValue({ status: 'COMPLETE', playerId: '0' });

      const result = resolveCombatState(G, { playerId: '1' });

      expect(mocks.handleBattleResolution).toHaveBeenCalledTimes(1);
      expect(mocks.resolveCombatTriggers).toHaveBeenCalledExactlyOnceWith(G, priority);
      expect(mocks.handleCombatEnd).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
    },
  );
});

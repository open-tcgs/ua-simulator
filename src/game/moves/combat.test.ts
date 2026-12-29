import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestGameState, createTestCard, createTestField } from '../test/factories';
import { moves } from './combat';
import {
  EffectResolver,
  getPlayerField,
  getOpponentField,
  isLegalBlocker,
  canSkipBlock,
  isTargetProtected,
  isLegalSnipeTarget,
} from '../effectResolver';
import { newCombatState } from '../atoms';

vi.mock('../effectResolver', async () => {
  const actual = await vi.importActual<typeof import('../effectResolver')>('../effectResolver');
  return {
    ...actual,
    getPlayerField: vi.fn(),
    getOpponentField: vi.fn(),
    EffectResolver: {
      ...actual.EffectResolver,
      resolveCombatState: vi.fn(),
    },
    isLegalBlocker: vi.fn(),
    canSkipBlock: vi.fn(),
    isTargetProtected: vi.fn(),
    isLegalSnipeTarget: vi.fn(),
  };
});

describe('combat moves', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getPlayerField).mockReturnValue(
      createTestField({
        frontLine: [createTestCard({ restForDuration: 0 }), createTestCard({ restForDuration: 0 })],
      }),
    );
    vi.mocked(isTargetProtected).mockReturnValue(false);
    vi.mocked(isLegalSnipeTarget).mockReturnValue(true);
  });

  describe('startAttack', () => {
    it('initializes combatState and calls resolveCombatState', () => {
      const G = createTestGameState();

      moves.startAttack(G, 1, '0');

      expect(G.combatState.attackerIndex).toBe(1);
      expect(G.combatState.attackerId).toBe('0');
      expect(G.combatState.attackType).toBe('life');
      expect(G.combatState.phase).toBe('ATTACK_DECLARATION');
      expect(EffectResolver.resolveCombatState).toHaveBeenCalledWith(G, { playerId: '0' });
    });

    it('records snipe intent for startSnipeAttack', () => {
      const G = createTestGameState();
      G.playerTwoField.frontLine = [createTestCard()];
      vi.mocked(getPlayerField).mockReturnValue(
        createTestField({
          frontLine: [
            createTestCard(),
            createTestCard({ restForDuration: 0, keywords: { snipe: { name: 'snipe', value: 1 } } }),
          ],
        }),
      );

      moves.startSnipeAttack(G, 1, '0');

      expect(G.combatState.attackType).toBe('snipe');
    });

    it('rejects Snipe without the effective keyword before starting combat', () => {
      const G = createTestGameState();
      const before = structuredClone(G.combatState);
      expect(moves.startSnipeAttack(G, 1, '0')).toEqual({ invalid: true });
      expect(G.combatState).toEqual(before);
      expect(EffectResolver.resolveCombatState).not.toHaveBeenCalled();
    });
  });

  describe('declareBlock', () => {
    it('returns invalid: true for illegal blocker', () => {
      const G = createTestGameState();
      const blocker = createTestCard({ restForDuration: 0 });
      vi.mocked(getPlayerField).mockReturnValue(createTestField({ frontLine: [blocker] }));
      vi.mocked(isLegalBlocker).mockReturnValue(false);

      const result = moves.declareBlock(G, 0, '1');

      expect(result).toEqual({ invalid: true });
    });

    it.each(['rested', 'missing'] as const)(
      'rejects a %s blocker without advancing combat',
      (kind) => {
        const G = createTestGameState();
        G.combatState.phase = 'BLOCK_DECLARATION';
        const before = structuredClone(G.combatState);
        vi.mocked(getPlayerField).mockReturnValue(
          createTestField({
            frontLine: kind === 'rested' ? [createTestCard({ restForDuration: 1 })] : [],
          }),
        );
        vi.mocked(isLegalBlocker).mockReturnValue(true);

        expect(moves.declareBlock(G, 0, '1')).toEqual({ invalid: true });
        expect(G.combatState).toEqual(before);
        expect(EffectResolver.resolveCombatState).not.toHaveBeenCalled();
      },
    );

    it('sets blockerIndex and transitions phase', () => {
      const G = createTestGameState();
      G.combatState.phase = 'BLOCK_DECLARATION';
      const blocker = createTestCard({ restForDuration: 0 });
      vi.mocked(getPlayerField).mockReturnValue(createTestField({ frontLine: [blocker] }));
      vi.mocked(isLegalBlocker).mockReturnValue(true);

      moves.declareBlock(G, 0, '1');

      expect(G.combatState.blockerIndex).toBe(0);
      expect(G.combatState.phase).toBe('BLOCK_DECLARATION');
      expect(EffectResolver.resolveCombatState).toHaveBeenCalled();
    });
  });

  describe('skipBlock', () => {
    it('returns invalid: true when forceBlock active and defender has units', () => {
      const G = createTestGameState();
      G.combatState.forceBlockActive = true;
      vi.mocked(getPlayerField).mockReturnValue(createTestField({ frontLine: [createTestCard()] }));
      vi.mocked(canSkipBlock).mockReturnValue(false);

      const result = moves.skipBlock(G, '1');
      expect(result).toEqual({ invalid: true });
    });

    it('allows skip when forceBlock active but defender has no units', () => {
      const G = createTestGameState();
      G.combatState.forceBlockActive = true;
      vi.mocked(getPlayerField).mockReturnValue(createTestField({ frontLine: [] }));
      vi.mocked(canSkipBlock).mockReturnValue(true);

      moves.skipBlock(G, '1');
      expect(G.combatState.phase).toBe('RESOLVING_ATTACK_UNBLOCKED_TRIGGERS');
    });
  });

  describe('selectSnipeTarget', () => {
    it('sets snipeTargetIndex on combatState', () => {
      const G = createTestGameState();
      G.combatState = newCombatState();
      G.combatState.attackerIndex = 0;
      G.combatState.attackerId = '0';
      G.combatState.phase = 'SNIPE_TARGETING';
      G.combatState.attackerZone = 'frontLine';
      G.playerField.frontLine = [createTestCard({ gameCardId: 'attacker' })];
      vi.mocked(getPlayerField).mockReturnValue(
        createTestField({ frontLine: [createTestCard({ gameCardId: 'attacker' })] }),
      );
      vi.mocked(getOpponentField).mockReturnValue(
        createTestField({ frontLine: [createTestCard()] }),
      );

      moves.selectSnipeTarget(G, 0, '0');

      expect(G.combatState.snipeTargetIndex).toBe(0);
    });

    it('returns invalid for missing target unit', () => {
      const G = createTestGameState();
      G.combatState = newCombatState();
      vi.mocked(getOpponentField).mockReturnValue(createTestField({ frontLine: [] }));

      const result = moves.selectSnipeTarget(G, 0, '0');
      expect(result).toEqual({ invalid: true });
    });

    it('returns invalid for a protected snipe target', () => {
      const G = createTestGameState();
      G.combatState = newCombatState();
      G.combatState.attackerIndex = 0;
      G.combatState.attackerId = '0';
      G.combatState.phase = 'SNIPE_TARGETING';
      G.combatState.attackerZone = 'frontLine';
      vi.mocked(getPlayerField).mockReturnValue(
        createTestField({ frontLine: [createTestCard({ gameCardId: 'attacker' })] }),
      );
      vi.mocked(getOpponentField).mockReturnValue(
        createTestField({ frontLine: [createTestCard({ gameCardId: 'protected-target' })] }),
      );
      vi.mocked(isLegalSnipeTarget).mockReturnValue(false);

      const result = moves.selectSnipeTarget(G, 0, '0');

      expect(result).toEqual({ invalid: true });
      expect(G.combatState.snipeTargetIndex).toBeNull();
    });
  });

  describe('targetLife', () => {
    it('pushes lifeIndex to targetedLife', () => {
      const G = createTestGameState();
      G.combatState.targetedLife = [];

      moves.targetLife(G, 1, '0');

      expect(G.combatState.targetedLife).toContain(1);
    });
  });

  describe('endCombat', () => {
    it('resets combatState', () => {
      const G = createTestGameState();
      G.combatState.attackerId = '0';

      const result = moves.endCombat(G, '0');

      expect(G.combatState.attackerId).toBeNull();
      expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
      expect(G.postResolutionAction).toEqual({
        type: 'attackPhaseEnd',
        playerId: '0',
        attackPhaseEndTiming: 'onCombatPhaseEnd',
      });
    });

    it('Player 2 can end combat (Symmetry)', () => {
      const G = createTestGameState();
      moves.endCombat(G, '1');
      expect(G.combatState.attackerId).toBeNull();
    });
  });
});

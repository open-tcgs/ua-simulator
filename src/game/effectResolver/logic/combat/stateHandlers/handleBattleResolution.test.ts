import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleBattleResolution } from './handleBattleResolution';
import { createTestCard, createTestGameState } from '../../../../test/factories';

vi.mock('../resolveSnipe', () => ({
  resolveSnipe: vi.fn(),
}));
import { resolveSnipe } from '../resolveSnipe';

vi.mock('../resolveBattle', () => ({
  resolveBattle: vi.fn(),
}));
import { resolveBattle } from '../resolveBattle';

vi.mock('../resolveCombatResult', () => ({
  finishWinningBattle: vi.fn(),
}));
import { finishWinningBattle } from '../resolveCombatResult';

describe('handleBattleResolution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('resolves snipe and advances attacker wins to attack-win triggers', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.targetedPlayer = '1';
    G.combatState.attackerIndex = 0;
    G.combatState.snipeTargetIndex = 0;

    vi.mocked(resolveSnipe).mockReturnValue({
      battleResult: 'win',
      impactDamageDealt: false,
      abilitiesTriggered: false,
      invalid: false,
      combatEnded: false,
      status: 'COMPLETE',
      playerId: '0',
    });

    handleBattleResolution(G, '0');

    expect(resolveSnipe).toHaveBeenCalled();
    expect(G.combatState.battleResult).toBe('win');
    expect(G.combatState.phase).toBe('RESOLVING_ATTACK_WIN_TRIGGERS');
  });

  it('resolves battle and skips attack-win triggers if the attacker loses', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.targetedPlayer = '1';
    G.combatState.attackerIndex = 0;
    G.combatState.blockerIndex = 0;

    vi.mocked(resolveBattle).mockReturnValue({
      battleResult: 'loss',
      impactDamageDealt: false,
      abilitiesTriggered: false,
      combatEnded: false,
      invalid: false,
      status: 'COMPLETE',
      playerId: '0',
    });

    handleBattleResolution(G, '0');

    expect(resolveBattle).toHaveBeenCalled();
    expect(G.combatState.battleResult).toBe('loss');
    expect(G.combatState.phase).toBe('RESOLVING_LIFE_TRIGGERS');
  });

  it('records a temporary Nullify Impact immediately before battle resolution', () => {
    const blocker = createTestCard({
      gameCardId: 'blocker',
      tempKeywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
    });
    const G = createTestGameState();
    G.playerTwoField.frontLine = [blocker];
    G.combatState.attackerId = '0';
    G.combatState.targetedPlayer = '1';
    G.combatState.attackerIndex = 0;
    G.combatState.blockerIndex = 0;

    vi.mocked(resolveBattle).mockReturnValue({
      battleResult: 'win',
      impactDamageDealt: false,
      abilitiesTriggered: false,
      combatEnded: false,
      invalid: false,
      status: 'COMPLETE',
      playerId: '0',
    });

    handleBattleResolution(G, '0');

    expect(G.combatState.blockerHadNullifyImpact).toBe(true);
  });

  it('resolves Snipe against the saved target card after an earlier unit shifts indexes', () => {
    const target = createTestCard({ gameCardId: 'snipe-target' });
    const G = createTestGameState();
    G.playerTwoField.frontLine = [target];
    G.combatState.attackerId = '0';
    G.combatState.targetedPlayer = '1';
    G.combatState.attackerIndex = 0;
    G.combatState.snipeTargetIndex = 1;
    G.combatState.snipeTargetCardId = 'snipe-target';

    vi.mocked(resolveSnipe).mockReturnValue({
      battleResult: 'loss',
      impactDamageDealt: false,
      abilitiesTriggered: false,
      invalid: false,
      combatEnded: false,
      status: 'COMPLETE',
      playerId: '0',
    });

    handleBattleResolution(G, '0');

    expect(resolveSnipe).toHaveBeenCalledWith(G, 0, 0, '0', ['0', '1'], undefined);
  });

  it('fizzles Snipe when the saved target leaves instead of retargeting or dealing life damage', () => {
    const survivor = createTestCard({ gameCardId: 'snipe-survivor' });
    const G = createTestGameState();
    G.playerTwoField.frontLine = [survivor];
    G.combatState.attackerId = '0';
    G.combatState.targetedPlayer = '1';
    G.combatState.attackerIndex = 0;
    G.combatState.snipeTargetIndex = 0;
    G.combatState.snipeTargetCardId = 'snipe-removed';
    G.combatState.lifeToTarget = 0;

    handleBattleResolution(G, '0');

    expect(resolveSnipe).not.toHaveBeenCalled();
    expect(G.combatState.phase).toBe('RESOLVING_END_TRIGGERS');
    expect(G.combatState.lifeToTarget).toBe(0);
  });

  it.each([
    ['departed-blocker', 'RESOLVING_END_TRIGGERS'],
    [undefined, 'DAMAGE_RESOLUTION'],
  ] as const)(
    'routes an attack with no current blocker and blocker ID %s to %s',
    (blockerCardId, phase) => {
      const G = createTestGameState();
      G.combatState.attackerId = '0';
      G.combatState.targetedPlayer = '1';
      G.combatState.blockerIndex = null;
      G.combatState.blockerCardId = blockerCardId;
      G.combatState.targetedLife = [0];

      handleBattleResolution(G, '0');

      expect(resolveBattle).not.toHaveBeenCalled();
      expect(G.combatState.phase).toBe(phase);
      expect(G.combatState.battleResult).toBeUndefined();
    },
  );

  it('evaluates a conditional continuous Nullify Impact before battle resolution', () => {
    const blocker = createTestCard({
      gameCardId: 'conditional-blocker',
      cardsUnder: [createTestCard({ gameCardId: 'face-down-under', visibility: 'private' })],
      abilities: [
        {
          id: 'conditional-nullify-impact',
          timing: 'continuous',
          conditions: [
            {
              type: 'cardsUnderCount',
              operator: '>=',
              value: 1,
              restrictions: { visibility: 'hidden' },
            },
          ],
          actions: [{ type: 'gainKeyword', target: 'self', keyword: 'nullifyImpact' }],
        },
      ],
    });
    const G = createTestGameState();
    G.playerTwoField.frontLine = [blocker];
    G.combatState.attackerId = '0';
    G.combatState.targetedPlayer = '1';
    G.combatState.attackerIndex = 0;
    G.combatState.blockerIndex = 0;

    vi.mocked(resolveBattle).mockReturnValue({
      battleResult: 'win',
      impactDamageDealt: false,
      abilitiesTriggered: false,
      combatEnded: false,
      invalid: false,
      status: 'COMPLETE',
      playerId: '0',
    });

    handleBattleResolution(G, '0');

    expect(blocker.tempKeywords.nullifyImpact).toBeUndefined();
    expect(G.combatState.blockerHadNullifyImpact).toBe(true);
  });
  it('forwards WAITING_FOR_INPUT to player 0 when battle resolution owns player 0', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '1';
    G.combatState.targetedPlayer = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.blockerIndex = 0;

    vi.mocked(resolveBattle).mockReturnValue({
      battleResult: 'loss',
      impactDamageDealt: false,
      abilitiesTriggered: false,
      combatEnded: false,
      invalid: false,
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
      playerId: '0',
    });

    const result = handleBattleResolution(G, '1');

    expect(resolveBattle).toHaveBeenCalled();
    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
      playerId: '0',
    });
    expect(G.combatState.phase).not.toBe('RESOLVING_END_TRIGGERS');
  });

  it('forwards WAITING_FOR_INPUT to player 1 when battle resolution owns player 1', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.targetedPlayer = '1';
    G.combatState.attackerIndex = 0;
    G.combatState.blockerIndex = 0;

    vi.mocked(resolveBattle).mockReturnValue({
      battleResult: 'loss',
      impactDamageDealt: false,
      abilitiesTriggered: false,
      combatEnded: false,
      invalid: false,
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
      playerId: '1',
    });

    const result = handleBattleResolution(G, '0');

    expect(resolveBattle).toHaveBeenCalled();
    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
      playerId: '1',
    });
    expect(G.combatState.phase).not.toBe('RESOLVING_END_TRIGGERS');
  });

  it('finishes a winning battle before awaiting a field replacement', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.combatState.attackerId = '0';
    G.combatState.targetedPlayer = '1';
    G.combatState.attackerIndex = 0;
    G.combatState.blockerIndex = 0;
    G.pendingPlayCard = {
      cardId: blocker.gameCardId,
      playerId: '1',
      resting: true,
      targetZone: 'energyLine',
    };

    vi.mocked(resolveBattle).mockReturnValue({
      battleResult: 'win',
      impactDamageDealt: false,
      abilitiesTriggered: false,
      combatEnded: false,
      invalid: false,
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
      playerId: '1',
    });

    const result = handleBattleResolution(G, '0');

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
      playerId: '1',
    });
    expect(finishWinningBattle).toHaveBeenCalledWith(G, attacker, blocker, '0');
    expect(G.combatState.phase).toBe('RESOLVING_ATTACK_WIN_TRIGGERS');
  });

  it('advances to DAMAGE_RESOLUTION if neither snipe nor blocker are set', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.targetedPlayer = '1';

    handleBattleResolution(G, '0');

    expect(G.combatState.phase).toBe('DAMAGE_RESOLUTION');
  });
  it.each(['life', 'snipe'] as const)(
    'routes a defender victory for %s to the correct timing window',
    (attackType) => {
      const G = createTestGameState();
      Object.assign(G.combatState, {
        attackerId: '0',
        targetedPlayer: '1',
        attackerIndex: 0,
        blockerIndex: attackType === 'life' ? 0 : null,
        snipeTargetIndex: attackType === 'snipe' ? 0 : null,
        blockerCardId: 'blocker',
        attackType,
      });
      const resolver = attackType === 'life' ? resolveBattle : resolveSnipe;
      vi.mocked(resolver).mockReturnValue({
        battleResult: 'loss',
        impactDamageDealt: false,
        abilitiesTriggered: false,
        combatEnded: false,
        invalid: false,
        status: 'COMPLETE',
        playerId: '0',
      });
      handleBattleResolution(G, '0');
      expect(resolver).toHaveBeenCalledOnce();
      expect(G.combatState.phase).toBe('RESOLVING_BLOCK_WIN_TRIGGERS');
    },
  );
});

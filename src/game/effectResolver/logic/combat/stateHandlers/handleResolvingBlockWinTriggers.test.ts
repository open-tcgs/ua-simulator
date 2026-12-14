import { describe, expect, it } from 'vitest';
import {
  createTestCard,
  createTestCombatState,
  createTestGameState,
} from '../../../../test/factories';
import type { CardAbility } from '@core-types';
import { handleResolvingBlockWinTriggers } from './handleResolvingBlockWinTriggers';

function fixture() {
  const battleWin: CardAbility = {
    id: 'battle-win',
    timing: 'onBattleWin',
    conditions: [{ type: 'triggeringCardIsSource' }, { type: 'battleResult', value: 'win' }],
    actions: [{ type: 'draw', count: 1 }],
  };
  const G = createTestGameState();
  const blocker = createTestCard({
    gameCardId: 'winner',
    abilities: [
      {
        id: 'block-win',
        timing: 'onBlockWin',
        conditions: [{ type: 'battleResult', value: 'win' }],
        actions: [{ type: 'draw', count: 1 }],
      },
      battleWin,
    ],
  });
  G.playerTwoField.frontLine = [
    blocker,
    createTestCard({ gameCardId: 'other', abilities: blocker.abilities }),
  ];
  G.combatState = createTestCombatState({
    attackerId: '0',
    attackerCardId: 'attacker',
    targetedPlayer: '1',
    blockerCardId: 'winner',
    attackType: 'life',
    battleResult: 'loss',
  });
  return G;
}

describe('actual block victory dispatch', () => {
  it('queues only the winning blocker with defender-relative conditions and attack-turn provenance', () => {
    const G = fixture();
    handleResolvingBlockWinTriggers(G, '0');
    expect(G.triggerBuffer.map(({ ability }) => ability.id)).toEqual(['block-win', 'battle-win']);
    expect(G.triggerBuffer[0]).toMatchObject({
      ability: { id: 'block-win' },
      context: {
        playerId: '1',
        turnPlayerId: '0',
        triggeringCardId: 'winner',
        battleResult: 'loss',
        attackerCardId: 'attacker',
        blockerCardId: 'winner',
      },
    });
    expect(G.combatState.phase).toBe('RESOLVING_LIFE_TRIGGERS');
  });

  it('queues the generic battle-win timing for the exact winning Snipe defender', () => {
    const G = fixture();
    G.combatState.attackType = 'snipe';
    handleResolvingBlockWinTriggers(G, '0');
    expect(G.triggerBuffer).toHaveLength(1);
    expect(G.triggerBuffer[0]).toMatchObject({
      sourceCardId: 'winner',
      ability: { id: 'battle-win' },
      context: {
        playerId: '1',
        turnPlayerId: '0',
        triggeringCardId: 'winner',
        battleResult: 'loss',
      },
    });
    expect(G.combatState.phase).toBe('RESOLVING_LIFE_TRIGGERS');
  });

  it.each(['win', 'notBlocked'] as const)('does not queue after attacker result %s', (result) => {
    const G = fixture();
    G.combatState.battleResult = result;
    handleResolvingBlockWinTriggers(G, '0');
    expect(G.triggerBuffer).toHaveLength(0);
  });

  it('does not substitute another field character if the exact blocker has left', () => {
    const G = fixture();
    G.playerTwoField.frontLine.shift();
    handleResolvingBlockWinTriggers(G, '0');
    expect(G.triggerBuffer).toHaveLength(0);
  });
});

import { describe, expect, it } from 'vitest';
import type { GameState } from '@core-types';
import type { CardAbility } from '../../types/actions/publicTypes';
import type { CardDefinition } from '../../types/card/publicTypes';
import { instantiateCardDefinition } from '../../types/card/runtime';
import { deRaidHandler } from '../actions/deraid';
import { executeRaid } from '../movement/stacks';
import {
  createTestCard,
  createTestCombatState,
  createTestGameState,
} from '../test/factories';
import { resolveCombatTriggers } from './logic/combat/resolveCombatTriggers';
import { handleResolvingAttackWinTriggers } from './logic/combat/stateHandlers/handleResolvingAttackWinTriggers';

function makeAttacker(instanceId: string, grantId = 'ready-on-win', namedOPT?: string) {
  const definition = createTestCard({
    name: 'Attacker',
    restForDuration: 0,
    abilities: [
      {
        id: 'passive-attack-win',
        timing: 'duringYourTurn',
        actions: [
          {
            type: 'gainAbility',
            target: 'self',
            grantedAbility: {
              id: grantId,
              timing: 'onAttackWin',
              oncePerTurn: true,
              ...(namedOPT ? { namedOPT } : {}),
              actions: [{ type: 'switchState', target: 'self', state: 'active' }],
            },
          },
        ],
      },
    ],
  });
  return instantiateCardDefinition<CardAbility, CardDefinition>(definition, instanceId);
}

function resolveBlockedWin(G: GameState, attackerIndex: number) {
  const attacker = G.playerField.frontLine[attackerIndex];
  // Enter after BP comparison, with the attacker rested by declaration. A
  // repeat win assumes another effect readied the attacker before declaring.
  attacker.restForDuration = 1;
  G.combatState = createTestCombatState({
    attackerIndex,
    attackerId: '0',
    targetedPlayer: '1',
    battleResult: 'win',
  });
  handleResolvingAttackWinTriggers(G, '0');
  expect(resolveCombatTriggers(G, '0').status).toBe('COMPLETE');
  return G.playerField.frontLine[attackerIndex].restForDuration;
}

describe('printed attack-win self-grant usage', () => {
  it('gives each copy a separate use and rejects either copy’s second win', () => {
    const G = createTestGameState({ turnPlayerId: '0' });
    G.playerField.frontLine = [makeAttacker('first'), makeAttacker('second')];

    expect(resolveBlockedWin(G, 0)).toBe(0);
    expect(resolveBlockedWin(G, 1)).toBe(0);
    expect(resolveBlockedWin(G, 0)).toBe(1);
    expect(resolveBlockedWin(G, 1)).toBe(1);
  });

  it.each([undefined, 'shared-ready'])(
    'resets the promoted base’s per-card use and preserves other limits (%s)',
    (namedOPT) => {
      const G = createTestGameState({ turnPlayerId: '0' });
      const base = makeAttacker('base', 'ready-on-win', namedOPT);
      const other = makeAttacker('other', namedOPT ? 'ready-on-win' : 'other-ready');
      const raid = createTestCard({
        name: 'Attacker',
        gameCardId: 'raid',
        raidTargets: ['Attacker'],
        restForDuration: 0,
      });
      const field = G.playerField;
      field.frontLine = [base, other];
      field.hand = [raid];

      expect(resolveBlockedWin(G, 0)).toBe(0);
      const baseUse = G.turnHistory.usedAbilities[0];
      expect(baseUse).toBeDefined();
      expect(resolveBlockedWin(G, 0)).toBe(1);
      expect(resolveBlockedWin(G, 1)).toBe(0);
      const otherUse = G.turnHistory.usedAbilities[1];
      expect(otherUse).toBeDefined();

      executeRaid(G, field, '0', raid, base, 'frontLine', 0, raid.gameCardId, '0');
      expect(field.frontLine[0]).toMatchObject({ gameCardId: 'raid', raidedCard: 'base' });
      const afterRaid = [...G.turnHistory.usedAbilities];
      expect(deRaidHandler(G, { type: 'deRaid', target: 'self' }, raid.gameCardId, '0', 0)).toBe(1);
      expect(field.frontLine[0]).toMatchObject({ gameCardId: 'base', restForDuration: 0 });
      const afterPromotion = [...G.turnHistory.usedAbilities];

      expect(resolveBlockedWin(G, 0)).toBe(namedOPT ? 1 : 0);
      expect(afterRaid).toEqual([otherUse]);
      expect(afterPromotion).toEqual([otherUse]);
      expect(G.turnHistory.usedNamedAbilities).toEqual(namedOPT ? [`0:${namedOPT}`] : []);
      expect(resolveBlockedWin(G, 0)).toBe(1);
      expect(resolveBlockedWin(G, 1)).toBe(1);
    },
  );
});

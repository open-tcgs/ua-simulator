import { describe, expect, it } from 'vitest';
import { createTestAbility, createTestCard, createTestGameState } from '../../../test/factories';
import { filterSuppressedLifeDamageTriggers } from './lifeDamageTriggers';

describe('conditional damage-trigger suppression', () => {
  it.each([
    [false, false, false, false],
    [true, false, false, true],
    [true, true, false, false],
    [true, false, true, false],
  ])(
    'Raid=%s blanket suppression=%s timing suppression=%s',
    (raided, suppressed, timingSuppressed, blocks) => {
      const ability = createTestAbility({
        id: 'conditional-active-suppression',
        timing: 'continuous',
        conditions: [{ type: 'isRaided' }],
        suppressTriggerTypesOnDamage: ['active'],
      });
      const attacker = createTestCard({
        gameCardId: 'attacker',
        isRaided: raided,
        abilities: [ability],
        abilitiesSuppressed: suppressed,
        suppressedTimings: timingSuppressed ? ['continuous'] : [],
      });
      const life = createTestCard({
        abilities: [
          createTestAbility({ id: 'active', timing: 'onTrigger', triggerType: 'active' }),
          createTestAbility({ id: 'draw', timing: 'onTrigger', triggerType: 'draw' }),
        ],
      });
      const G = createTestGameState({ playerId: '0', playerTwoId: '1' });
      G.playerField.frontLine = [attacker];
      G.combatState = {
        ...G.combatState,
        attackerId: '0',
        attackerIndex: 0,
        attackerZone: 'frontLine',
      };
      expect(filterSuppressedLifeDamageTriggers(G, life).abilities.map((a) => a.id)).toEqual(
        blocks ? ['draw'] : ['active', 'draw'],
      );
      expect(life.abilities).toHaveLength(2);
    },
  );

  it('honors a gained suppression ability independently of suppressed printed abilities', () => {
    const ability = createTestAbility({
      id: 'gained',
      timing: 'continuous',
      suppressTriggerTypesOnDamage: ['active'],
    });
    const attacker = createTestCard({
      gameCardId: 'attacker',
      tempAbilities: [ability],
      suppressionEffects: [{ scope: 'base', duration: 'turn', playerId: '0' }],
    });
    const life = createTestCard({
      abilities: [createTestAbility({ timing: 'onTrigger', triggerType: 'active' })],
    });
    const G = createTestGameState({ playerId: '0', playerTwoId: '1' });
    G.playerField.frontLine = [attacker];
    G.combatState = {
      ...G.combatState,
      attackerId: '0',
      attackerIndex: 0,
      attackerZone: 'frontLine',
    };
    expect(filterSuppressedLifeDamageTriggers(G, life).abilities).toHaveLength(0);
  });
});

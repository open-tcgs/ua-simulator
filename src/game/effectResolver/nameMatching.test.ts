import { isRaidTargetMatch } from '@engine/utils';
import { describe, it, expect } from 'vitest';
import { createTestGameState, createTestCard } from '../test/factories';
import { triggerAbilities, query } from '../effectResolver';

describe('Card Name Aliasing ("Treated As")', () => {
  describe('Raid Targeting', () => {
    it('should match a raid target if the target card has the name as an alias', () => {
      const targetCard = {
        ...createTestCard({ color: 'yellow' }),
        name: 'Dual Wielder',
        aliases: ['Kirito', 'Eugeo'],
      };

      const raidCardK = {
        ...createTestCard(),
        raidTargets: ['Kirito'],
      };

      const raidCardE = {
        ...createTestCard(),
        raidTargets: ['Eugeo'],
      };

      expect(isRaidTargetMatch(raidCardK, targetCard)).toBe(true);
      expect(isRaidTargetMatch(raidCardE, targetCard)).toBe(true);
      expect(isRaidTargetMatch({ ...createTestCard(), raidTargets: ['Asuna'] }, targetCard)).toBe(
        false,
      );
    });
  });

  describe('Ability Conditions (cardExists)', () => {
    it('should find a card if it is on the field via its alias', () => {
      const G = createTestGameState();
      const aliasedCard = {
        ...createTestCard({ color: 'purple' }),
        name: 'Dual Wielder',
        aliases: ['Kirito'],
      };

      G.playerField.frontLine = [aliasedCard];

      const condition = {
        type: 'cardExists' as const,
        targetCardName: 'Kirito',
      };

      expect(query.checkCondition(G, condition, 'source-id', '0')).toBe(true);

      condition.targetCardName = 'Dual Wielder';
      expect(query.checkCondition(G, condition, 'source-id', '0')).toBe(true);

      condition.targetCardName = 'Asuna';
      expect(query.checkCondition(G, condition, 'source-id', '0')).toBe(false);
    });
  });

  describe('Effect Restrictions', () => {
    it('should filter targets based on aliases', () => {
      const G = createTestGameState();
      const aliasedCard = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'aliased-id',
        name: 'Dual Wielder',
        aliases: ['Kirito'],
      };
      const normalCard = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'normal-id',
        name: 'Asuna',
      };

      G.playerField.frontLine = [aliasedCard, normalCard];
      G.playerField.apAvailable = 1;

      const ability = {
        id: 'test-ability',
        timing: 'onPlayed' as const,
        description: 'Target Kirito',
        actions: [
          {
            type: 'sideline' as const,
            target: 'choice' as const,
            restrictions: {
              name: 'Kirito',
            },
          },
        ],
      };

      // We need to resolve the ability to check getValidTargetsForAction indirectly or directly
      // Let's use triggerAbilities which calls getValidTargetsForAction
      const sourceCard = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'source-id',
        abilities: [ability],
      };
      G.playerField.frontLine.push(sourceCard);

      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'source-id' });

      expect(G.pendingAbilities.length).toBe(1);
      const pending = G.pendingAbilities[0];
      expect(pending.ability.actions[0].validTargets).toContain('aliased-id');
      expect(pending.ability.actions[0].validTargets).not.toContain('normal-id');
    });

    it('should exclude cards based on aliases', () => {
      const G = createTestGameState();
      const aliasedCard = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'aliased-id',
        name: 'Dual Wielder',
        aliases: ['Kirito'],
      };
      const normalCard = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'normal-id',
        name: 'Asuna',
      };

      G.playerField.frontLine = [aliasedCard, normalCard];
      G.playerField.apAvailable = 1;

      const ability = {
        id: 'test-ability',
        timing: 'onPlayed' as const,
        description: 'Target non-Kirito',
        actions: [
          {
            type: 'sideline' as const,
            target: 'choice' as const,
            restrictions: {
              excludeName: 'Kirito',
            },
          },
        ],
      };

      const sourceCard = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'source-id',
        abilities: [ability],
      };
      G.playerField.frontLine.push(sourceCard);

      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'source-id' });

      expect(G.pendingAbilities.length).toBe(1);
      const pending = G.pendingAbilities[0];
      expect(pending.ability.actions[0].validTargets).not.toContain('aliased-id');
      expect(pending.ability.actions[0].validTargets).toContain('normal-id');
    });
  });
});

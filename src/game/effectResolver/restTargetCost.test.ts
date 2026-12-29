import { embeddedTestCard } from '../test/factories';
import { describe, it, expect } from 'vitest';
import { GameState } from '@core-types';
import { checkAbilityPreamble } from './logic/checkAbilityPreamble';
import { payCost } from './mutators/payCost';
import {
  createTestAbility,
  createTestGameState,
  createTestCard,
  createTestField,
} from '../test/factories';
import { getValidRestCostTargets } from './queries/restTargetCost';

describe('restTarget cost', () => {
  function createState(overrides?: Partial<GameState>): GameState {
    return createTestGameState({
      playerField: createTestField({
        apAvailable: 0,
        energyAvailable: 0,
      }),
      turnHistory: {
        canApDraw: true,
        canMoveCards: true,
        sidelinedThisTurn: false,
        cardsSidelinedByAbility: [],
        usedAbilities: [],
        usedNamedAbilities: [],
        processedEventCount: 0,
        opponentSidelinedThisTurn: false,
        attackCount: {},
        blockCount: {},
        events: [],
      },
      ...overrides,
    });
  }

  describe('checkAbilityPreamble', () => {
    const sourceCardId = 'source-1';
    const playerId = '0';

    it('should return true (dryRun) when a matching active card exists on field', () => {
      const G = createState();
      const target = createTestCard({
        gameCardId: 'target-1',
        name: 'SampleEC SampleED',
        restForDuration: 0,
      });
      G.playerField.frontLine = [
        createTestCard({ gameCardId: sourceCardId, restForDuration: 0 }),
        target,
      ];

      const ability = createTestAbility({
        id: 'rest-target-1',
        cost: {
          restTarget: {
            restrictions: { name: 'SampleEC SampleED' },
          },
        },
      });

      expect(checkAbilityPreamble(G, ability, sourceCardId, playerId, true)).toBe(true);
    });

    it('should return false (dryRun) when no matching active card exists', () => {
      const G = createState();
      G.playerField.frontLine = [createTestCard({ gameCardId: sourceCardId, restForDuration: 0 })];

      const ability = createTestAbility({
        id: 'rest-target-2',
        cost: {
          restTarget: {
            restrictions: { name: 'SampleEC SampleED' },
          },
        },
      });

      expect(checkAbilityPreamble(G, ability, sourceCardId, playerId, true)).toBe(false);
    });

    it('should return false when matching card is already resting', () => {
      const G = createState();
      const target = createTestCard({
        gameCardId: 'target-1',
        name: 'SampleEC SampleED',
        restForDuration: 1,
      });
      G.playerField.frontLine = [
        createTestCard({ gameCardId: sourceCardId, restForDuration: 0 }),
        target,
      ];

      const ability = createTestAbility({
        id: 'rest-target-3',
        cost: {
          restTarget: {
            restrictions: { name: 'SampleEC SampleED' },
          },
        },
      });

      expect(checkAbilityPreamble(G, ability, sourceCardId, playerId, true)).toBe(false);
    });

    it('should exclude the source card itself from valid targets', () => {
      const G = createState();
      // Source card matches the restriction name but should be excluded
      G.playerField.frontLine = [
        createTestCard({
          gameCardId: sourceCardId,
          name: 'SampleEC SampleED',
          restForDuration: 0,
        }),
      ];

      const ability = createTestAbility({
        id: 'rest-target-4',
        cost: {
          restTarget: {
            restrictions: { name: 'SampleEC SampleED' },
          },
        },
      });

      expect(checkAbilityPreamble(G, ability, sourceCardId, playerId, true)).toBe(false);
    });

    it('should honor zone restrictions when finding restTarget cost targets', () => {
      const G = createState();
      const frontTarget = createTestCard({
        gameCardId: 'front-target',
        name: 'Wanderer',
        restForDuration: 0,
      });
      const energyTarget = createTestCard({
        gameCardId: 'energy-target',
        name: 'Wanderer',
        restForDuration: 0,
      });
      G.playerField.frontLine = [
        createTestCard({ gameCardId: sourceCardId, restForDuration: 0 }),
        frontTarget,
      ];
      G.playerField.energyLine = [energyTarget];

      const cost = {
        restTarget: {
          restrictions: { name: 'Wanderer', zones: ['frontLine' as const] },
        },
      };

      expect(getValidRestCostTargets(G, G.playerField, cost, sourceCardId)).toEqual([
        'front-target',
      ]);
    });
  });

  describe('payCost', () => {
    it('should rest the selected card when paying restTarget cost', () => {
      const G = createState();
      const source = createTestCard({ gameCardId: 'source-1', restForDuration: 0 });
      const target = createTestCard({
        gameCardId: 'target-1',
        name: 'SampleEC SampleED',
        restForDuration: 0,
      });
      G.playerField.frontLine = [source, target];

      const cost = {
        restTarget: {
          restrictions: { name: 'SampleEC SampleED' },
        },
      };

      const result = payCost(G, cost, 'source-1', '0', 'target-1');
      expect(result).toBe(true);
      expect(target.restForDuration).toBe(1);
    });

    it('should not rest source card even if it matches restrictions', () => {
      const G = createState();
      const source = createTestCard({
        gameCardId: 'source-1',
        name: 'SampleEC SampleED',
        restForDuration: 0,
      });
      G.playerField.frontLine = [source];

      const cost = {
        restTarget: {
          restrictions: { name: 'SampleEC SampleED' },
        },
      };

      const result = payCost(G, cost, 'source-1', '0');
      expect(result).toBe(false);
    });

    it('should return false when target is already resting', () => {
      const G = createState();
      const target = createTestCard({
        gameCardId: 'target-1',
        name: 'SampleEC SampleED',
        restForDuration: 1,
      });
      G.playerField.frontLine = [
        createTestCard({ gameCardId: 'source-1', restForDuration: 0 }),
        target,
      ];

      const cost = {
        restTarget: {
          restrictions: { name: 'SampleEC SampleED' },
        },
      };

      const result = payCost(G, cost, 'source-1', '0', 'target-1');
      expect(result).toBe(false);
    });

    it('should auto-select first valid target when no selectedCardId', () => {
      const G = createState();
      const source = createTestCard({ gameCardId: 'source-1', restForDuration: 0 });
      const target = createTestCard({
        gameCardId: 'target-1',
        name: 'SampleEC SampleED',
        restForDuration: 0,
      });
      G.playerField.frontLine = [source, target];

      const cost = {
        restTarget: {
          restrictions: { name: 'SampleEC SampleED' },
        },
      };

      const result = payCost(G, cost, 'source-1', '0');
      expect(result).toBe(true);
      expect(target.restForDuration).toBe(1);
    });

    it('should not mutate state during dryRun', () => {
      const G = createState();
      const source = createTestCard({ gameCardId: 'source-1', restForDuration: 0 });
      const target = createTestCard({
        gameCardId: 'target-1',
        name: 'SampleEC SampleED',
        restForDuration: 0,
      });
      G.playerField.frontLine = [source, target];

      const cost = {
        restTarget: {
          restrictions: { name: 'SampleEC SampleED' },
        },
      };

      const result = payCost(G, cost, 'source-1', '0', 'target-1', true);
      expect(result).toBe(true);
      expect(target.restForDuration).toBe(0);
    });

    it('should find targets on energy line too', () => {
      const G = createState();
      const source = createTestCard({ gameCardId: 'source-1', restForDuration: 0 });
      const target = createTestCard({
        gameCardId: 'target-1',
        name: 'SampleEC SampleED',
        restForDuration: 0,
      });
      G.playerField.frontLine = [source];
      G.playerField.energyLine = [target];

      const cost = {
        restTarget: {
          restrictions: { name: 'SampleEC SampleED' },
        },
      };

      const result = payCost(G, cost, 'source-1', '0', 'target-1');
      expect(result).toBe(true);
      expect(target.restForDuration).toBe(1);
    });

    it('should work with Player 2 symmetrically', () => {
      const G = createState();
      const source = createTestCard({ gameCardId: 'source-p2', restForDuration: 0 });
      const target = createTestCard({
        gameCardId: 'target-p2',
        name: 'SampleEC SampleED',
        restForDuration: 0,
      });
      G.playerTwoField.frontLine = [source, target];

      const cost = {
        restTarget: {
          restrictions: { name: 'SampleEC SampleED' },
        },
      };

      const result = payCost(G, cost, 'source-p2', '1', 'target-p2');
      expect(result).toBe(true);
      expect(target.restForDuration).toBe(1);
    });

    it('should require ordered distinct targetGroups before paying a restTarget cost', () => {
      const G = createState();
      const source = createTestCard({ gameCardId: 'source-1', restForDuration: 0 });
      const fixtureDV = createTestCard({
        gameCardId: 'fixtureDV-1',
        name: 'SampleEJ',
        restForDuration: 0,
      });
      const bomb = createTestCard({
        gameCardId: 'bomb-1',
        name: 'Bomb',
        restForDuration: 0,
      });
      G.playerField.frontLine = [source, fixtureDV, bomb];

      const cost = {
        restTarget: {
          targetGroups: [
            { label: 'SampleEJ', restrictions: { name: 'SampleEJ' } },
            { label: 'Bomb', restrictions: { name: 'Bomb' } },
          ],
        },
      };

      expect(payCost(G, cost, 'source-1', '0', ['fixtureDV-1', 'bomb-1'])).toBe(true);
      expect(fixtureDV.restForDuration).toBe(1);
      expect(bomb.restForDuration).toBe(1);
      expect(G.turnHistory.events.filter((event) => event.type === 'cardRested')).toHaveLength(2);
    });

    it('should reject wrong order, duplicate, missing, and already-resting targetGroups atomically', () => {
      const createCostState = () => {
        const G = createState();
        const fixtureDV = createTestCard({
          gameCardId: 'fixtureDV-1',
          name: 'SampleEJ',
          restForDuration: 0,
        });
        const bomb = createTestCard({
          gameCardId: 'bomb-1',
          name: 'Bomb',
          restForDuration: 0,
        });
        G.playerField.frontLine = [
          createTestCard({ gameCardId: 'source-1', restForDuration: 0 }),
          fixtureDV,
          bomb,
        ];
        return { G, fixtureDV, bomb };
      };
      const cost = {
        restTarget: {
          targetGroups: [
            { label: 'SampleEJ', restrictions: { name: 'SampleEJ' } },
            { label: 'Bomb', restrictions: { name: 'Bomb' } },
          ],
        },
      };

      const wrongOrder = createCostState();
      expect(payCost(wrongOrder.G, cost, 'source-1', '0', ['bomb-1', 'fixtureDV-1'])).toBe(false);
      expect(wrongOrder.fixtureDV.restForDuration).toBe(0);
      expect(wrongOrder.bomb.restForDuration).toBe(0);

      const duplicate = createCostState();
      expect(payCost(duplicate.G, cost, 'source-1', '0', ['fixtureDV-1', 'fixtureDV-1'])).toBe(
        false,
      );
      expect(duplicate.fixtureDV.restForDuration).toBe(0);
      expect(duplicate.bomb.restForDuration).toBe(0);

      const missing = createCostState();
      missing.G.playerField.frontLine = missing.G.playerField.frontLine.filter(
        (card) => embeddedTestCard(card).name !== 'Bomb',
      );
      expect(payCost(missing.G, cost, 'source-1', '0', ['fixtureDV-1', 'bomb-1'])).toBe(false);
      expect(missing.fixtureDV.restForDuration).toBe(0);

      const resting = createCostState();
      resting.bomb.restForDuration = 1;
      expect(payCost(resting.G, cost, 'source-1', '0', ['fixtureDV-1', 'bomb-1'])).toBe(false);
      expect(resting.fixtureDV.restForDuration).toBe(0);
      expect(resting.bomb.restForDuration).toBe(1);
    });
  });
});

import { describe, expect, it } from 'vitest';
import { CardAbility, CardInstance, GameState } from '@core-types';
import { createTestCard, createTestGameState } from '../../test/factories';
import { isAbilitySuppressed } from '../queries/isAbilitySuppressed';
import {
  buildAbilitySuppressionEffect,
  isSuppressedByFieldEffects,
  liveSuppressionDescriptors,
} from './abilitySuppression';
import { syncPassiveStatModifierFieldEffects } from './sync';
import { projectLegacyResolvedEffects } from '../../attributes/projectLegacyResolvedAttributes';

describe('abilitySuppression passive field effects', () => {
  const sourceAbility: CardAbility = {
    id: 'suppressionActor-suppress-block',
    timing: 'continuous',
    description: 'Blockers cannot activate whenBlocking.',
    actions: [
      {
        type: 'suppressAbilities',
        target: 'battleOpponent',
        suppressedTimings: ['whenBlocking'],
        duration: 'whileSourceOnField',
      },
    ],
  };

  it('builds a BattleOpponentAbilitySuppressionFieldEffect for battleOpponent action', () => {
    const sourceCard = createTestCard({
      gameCardId: 'suppressionActor-1',
      abilities: [sourceAbility],
    }) as CardInstance;

    const effect = buildAbilitySuppressionEffect(
      sourceCard,
      sourceAbility,
      sourceAbility.actions[0],
      '0',
    );

    expect(effect).toEqual({
      type: 'abilitySuppression',
      targetMode: 'battleOpponent',
      target: 'battleOpponent',
      suppressedTimings: ['whenBlocking'],
      scope: undefined,
      conditions: [],
      sourceCardId: 'suppressionActor-1',
      sourceAbilityId: 'suppressionActor-suppress-block',
      sourceTiming: 'continuous',
      playerId: '0',
      duration: 'whileSourceOnField',
    });
  });

  it('suppresses whenBlocking for the blocker during combat against source attacker', () => {
    const sourceCard = createTestCard({
      gameCardId: 'suppressionActor-1',
      abilities: [sourceAbility],
    }) as CardInstance;
    const blockerCard = createTestCard({
      gameCardId: 'blocker-1',
      abilities: [],
    }) as CardInstance;

    const G = {
      playerId: '0',
      playerTwoId: '1',
      playerField: { frontLine: [sourceCard], energyLine: [] },
      playerTwoField: { frontLine: [blockerCard], energyLine: [] },
      fieldEffects: [],
      combatState: {
        attackerId: '0',
        attackerZone: 'frontLine',
        attackerCardId: 'suppressionActor-1',
        blockerCardId: 'blocker-1',
        blockerIndex: 0,
        targetedPlayer: '1',
      },
    } as unknown as GameState;

    syncPassiveStatModifierFieldEffects(G, sourceCard, '0');
    expect(G.fieldEffects).toHaveLength(0);

    expect(isSuppressedByFieldEffects(G, blockerCard, 'whenBlocking', false)).toBe(true);
    expect(isSuppressedByFieldEffects(G, blockerCard, 'onAttack', false)).toBe(false);
    expect(projectLegacyResolvedEffects(G).fieldEffects).toContainEqual(
      expect.objectContaining({
        type: 'abilitySuppression',
        targetMode: 'battleOpponent',
        sourceCardId: 'suppressionActor-1',
      }),
    );
    expect(G.fieldEffects).toHaveLength(0);
  });

  it('does not suppress when source is not battling the target', () => {
    const sourceCard = createTestCard({
      gameCardId: 'suppressionActor-1',
      abilities: [sourceAbility],
    }) as CardInstance;
    const innocentCard = createTestCard({
      gameCardId: 'other-1',
      abilities: [],
    }) as CardInstance;

    const G = {
      playerId: '0',
      playerTwoId: '1',
      playerField: { frontLine: [sourceCard], energyLine: [] },
      playerTwoField: { frontLine: [innocentCard], energyLine: [] },
      fieldEffects: [],
      combatState: {
        attackerId: '0',
        attackerZone: 'frontLine',
        attackerCardId: 'suppressionActor-1',
        blockerCardId: 'someone-else',
        blockerIndex: 1,
        targetedPlayer: '1',
      },
    } as unknown as GameState;

    syncPassiveStatModifierFieldEffects(G, sourceCard, '0');

    expect(isSuppressedByFieldEffects(G, innocentCard, 'whenBlocking', false)).toBe(false);
  });

  it.each([false, true])(
    'keeps mutually suppressing battle sources deterministic (reverse: %s)',
    (reverse) => {
      const ability: CardAbility = {
        id: 'suppress-battle-opponent',
        timing: 'continuous',
        actions: [
          {
            type: 'suppressAbilities',
            target: 'battleOpponent',
            suppressedTimings: ['continuous'],
            duration: 'whileSourceOnField',
          },
        ],
      };
      const G = createTestGameState();
      const attacker = createTestCard({ gameCardId: 'mutual-attacker', abilities: [ability] });
      const blocker = createTestCard({ gameCardId: 'mutual-blocker', abilities: [ability] });
      const playerZeroCard = reverse ? blocker : attacker;
      const playerOneCard = reverse ? attacker : blocker;
      G.playerField.frontLine = [playerZeroCard];
      G.playerTwoField.frontLine = [playerOneCard];
      G.combatState = {
        ...G.combatState,
        attackerId: reverse ? '1' : '0',
        attackerZone: 'frontLine',
        attackerCardId: attacker.gameCardId,
        blockerCardId: blocker.gameCardId,
        blockerIndex: 0,
        targetedPlayer: reverse ? '0' : '1',
      };
      syncPassiveStatModifierFieldEffects(G, playerZeroCard, '0');
      syncPassiveStatModifierFieldEffects(G, playerOneCard, '1');

      expect(Array.from(liveSuppressionDescriptors(G), ({ sourceCardId }) => sourceCardId)).toEqual(
        [playerZeroCard.gameCardId, playerOneCard.gameCardId],
      );
      expect([attacker, blocker].map((card) => isAbilitySuppressed(card, 'continuous', G))).toEqual(
        [true, true],
      );
    },
  );
});

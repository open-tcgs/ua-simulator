import { describe, it, expect } from 'vitest';
import { GrantTargetingProtectionAction } from '@core-types';
import { createTestGameState, createTestCard, createTestField } from '../test/factories';
import { GrantTargetingProtectionActionSchema } from '../../types/actions/grantTargetingProtection';
import { getActiveProtectionRulesForTarget } from '../effectResolver/queries/isTargetProtected';
import { getTargetingTaxesForCard } from '../effectResolver/queries/targetingTaxes';
import { grantTargetingProtectionHandler } from './grantTargetingProtection';

describe('grantTargetingProtectionHandler', () => {
  it('should add a targetingProtection field effect to the game state', () => {
    const card = createTestCard({ gameCardId: 'target-id' });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [card],
      }),
    });

    const action: GrantTargetingProtectionAction = {
      type: 'grantTargetingProtection',
      target: 'choice',
      duration: 'untilStartOfNextTurn',
      protections: [
        {
          sources: ['character'],
          actions: ['all'],
          sourceOwner: 'opponent',
          enforcement: { mode: 'block' },
        },
      ],
    };

    action.chosenTargets = ['target-id'];

    const result = grantTargetingProtectionHandler(G, action, 'source-id', '0', 0);

    expect(result).toBe(1);
    expect(G.fieldEffects).toHaveLength(1);
    expect(G.fieldEffects[0]).toMatchObject({
      type: 'targetingProtection',
      targetRestrictions: { cardId: ['target-id'] },
      protection: [
        {
          sources: ['character'],
          actions: ['all'],
          sourceOwner: 'opponent',
          enforcement: { mode: 'block' },
        },
      ],
      duration: 'untilStartOfNextTurn',
      playerId: '0',
    });
  });

  it.each([
    [true, 'turn'],
    [false, 'untilStartOfNextTurn'],
  ] as const)(
    'limits protection to the field (front only: %s, duration: %s)',
    (frontOnly, duration) => {
      const restrictions = {
        name: 'SampleEN SampleEO',
        ...(frontOnly ? { zones: ['frontLine'] } : {}),
      };
      const action = GrantTargetingProtectionActionSchema.parse({
        type: 'grantTargetingProtection',
        scope: 'playerField',
        target: 'all',
        duration,
        restrictions,
        protections: [
          {
            sources: ['ability'],
            actions: ['choose'],
            sourceOwner: 'opponent',
            enforcement: { mode: 'tax', cost: { placeFromHandToSideline: true } },
          },
        ],
      });
      const G = createTestGameState();
      expect(grantTargetingProtectionHandler(G, action, 'departed', '1', 0)).toBe(1);
      expect(G.fieldEffects).toHaveLength(1);
      expect(G.fieldEffects[0].duration).toBe(duration);

      const own = createTestCard({ gameCardId: 'own', name: 'SampleEN SampleEO' });
      const otherLine = createTestCard({ gameCardId: 'energy', name: 'SampleEN SampleEO' });
      const opposing = createTestCard({ gameCardId: 'opposing', name: 'SampleEN SampleEO' });
      const offField = createTestCard({ gameCardId: 'hand', name: 'SampleEN SampleEO' });
      const sidelined = createTestCard({ gameCardId: 'sideline', name: 'SampleEN SampleEO' });
      const attached = createTestCard({ gameCardId: 'under', name: 'SampleEN SampleEO' });
      const host = createTestCard({ gameCardId: 'host', cardsUnder: [attached] });
      G.playerTwoField.frontLine.push(own, host);
      G.playerTwoField.sidelined.push(sidelined);
      G.playerTwoField.energyLine.push(otherLine);
      G.playerTwoField.hand.push(offField);
      G.playerField.frontLine.push(opposing);

      expect(getActiveProtectionRulesForTarget(G, own)).toHaveLength(1);
      expect(getTargetingTaxesForCard(G, own.gameCardId, { playerId: '0' })).toHaveLength(1);
      expect(getTargetingTaxesForCard(G, own.gameCardId, { playerId: '1' })).toHaveLength(0);
      expect(getActiveProtectionRulesForTarget(G, otherLine)).toHaveLength(frontOnly ? 0 : 1);
      expect(getTargetingTaxesForCard(G, otherLine.gameCardId, { playerId: '0' })).toHaveLength(
        frontOnly ? 0 : 1,
      );
      for (const card of [offField, opposing, sidelined, attached]) {
        expect(getActiveProtectionRulesForTarget(G, card)).toHaveLength(0);
        expect(getTargetingTaxesForCard(G, card.gameCardId, { playerId: '0' })).toHaveLength(0);
      }

      expect(
        GrantTargetingProtectionActionSchema.safeParse({ ...action, target: 'choice' }).success,
      ).toBe(false);
      expect(
        GrantTargetingProtectionActionSchema.safeParse({ ...action, duration: 'permanent' })
          .success,
      ).toBe(false);
    },
  );

  it('should support turn duration', () => {
    const G = createTestGameState();
    const action: GrantTargetingProtectionAction = {
      type: 'grantTargetingProtection',
      target: 'choice',
      duration: 'turn',
      protections: [],
    };
    action.chosenTargets = ['target-id'];

    grantTargetingProtectionHandler(G, action, 'source-id', '0', 0);
    expect(G.fieldEffects[0].duration).toBe('turn');
  });
});

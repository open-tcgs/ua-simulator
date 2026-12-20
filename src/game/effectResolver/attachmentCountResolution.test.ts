import { Card, EffectAction } from '@core-types';
import { createTestCard } from '../test/factories';
import { describe, it, expect } from 'vitest';
import { moveCard, findCardContainer, getValidTargetsForAction, query } from '../effectResolver';
import { executeActions } from './execute';
import { createTestCtx, createTestGameState } from '../test/factories';

export function setupEffectTest() {
  const G = createTestGameState();
  const ctx = createTestCtx({
    currentPlayer: '0',
    playOrder: ['0', '1'],
  });

  return { G, ctx };
}

describe('Red PilotOne Mechanics', () => {
  it('should place cards under parent and find them', () => {
    const { G } = setupEffectTest();

    const fixtureET: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'fixtureET-1',
      name: 'Pilot One',
      cardsUnder: [],
    };

    const fixtureEV1: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'fixtureEV-1',
      name: 'Pilot Two',
      requiredEnergy: 2,
    };
    const fixtureEV2: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'fixtureEV-2',
      name: 'Pilot Two',
      requiredEnergy: 3,
    };

    G.playerField.frontLine = [fixtureET];
    G.playerField.sidelined = [fixtureEV1, fixtureEV2];

    // Move fixtureEV1 under PilotOne
    moveCard(G, 'fixtureEV-1', 'under', 'fixtureET-1');

    expect(fixtureET.cardsUnder?.length).toBe(1);
    expect(fixtureET.cardsUnder?.[0].gameCardId).toBe('fixtureEV-1');
    expect(G.playerField.sidelined.length).toBe(1);

    // Verify findCardContainer finds it in 'under'
    const container = findCardContainer(G, 'fixtureEV-1');
    expect(container?.zone).toBe('under');
    expect(container?.parentCardId).toBe('fixtureET-1');
  });

  it('uniqueProperty: should restrict picking cards with same requiredEnergy', () => {
    const { G } = setupEffectTest();

    const fixtureEV2a: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'fixtureEV-2a',
      requiredEnergy: 2,
    };
    const fixtureEV2b: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'fixtureEV-2b',
      requiredEnergy: 2,
    };
    const fixtureEV3: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'fixtureEV-3',
      requiredEnergy: 3,
    };

    G.playerField.sidelined = [fixtureEV2a, fixtureEV2b, fixtureEV3];

    const action: EffectAction = {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'under',
      restrictions: {
        uniqueProperty: 'requiredEnergy',
        zones: ['sidelined' as const],
      },
      chosenTargets: ['fixtureEV-2a'],
    };

    const valid = getValidTargetsForAction(G, action, '0', 'fixtureET-1');

    expect(valid).toContain('fixtureEV-3');
    expect(valid).not.toContain('fixtureEV-2b'); // Should be blocked by fixtureEV-2a having energy 2
  });

  it('cardsUnderCount condition should work', () => {
    const { G } = setupEffectTest();
    const fixtureET: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'fixtureET-1',
      cardsUnder: [
        { ...createTestCard({ color: 'red' }), visibility: 'public' },
        { ...createTestCard({ color: 'red' }), visibility: 'public' },
      ],
    };
    G.playerField.frontLine = [fixtureET];

    const cond = { type: 'cardsUnderCount', operator: '==', value: 2 } as const;
    expect(query.checkCondition(G, cond, 'fixtureET-1', '0')).toBe(true);

    const cond2 = { type: 'cardsUnderCount', operator: '==', value: 0 } as const;
    expect(query.checkCondition(G, cond2, 'fixtureET-1', '0')).toBe(false);
  });

  it('executeIfCount should work with multi-step movement', () => {
    const { G } = setupEffectTest();
    const underCard1 = createTestCard({ color: 'red' });
    const underCard2 = createTestCard({ color: 'red' });
    const fixtureET: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'fixtureET-1',
      restForDuration: 1,
      cardsUnder: [
        { ...underCard1, visibility: 'public' },
        { ...underCard2, visibility: 'public' },
      ],
    };
    G.playerField.frontLine = [fixtureET];

    const ability = {
      id: 'fixtureET-ability',
      actions: [
        {
          type: 'moveToZone',
          target: 'choice',
          destinationZone: 'hand',
          restrictions: { zones: ['under' as const] },
          chosenTargets: [underCard1.gameCardId, underCard2.gameCardId],
        },
        {
          type: 'switchState',
          target: 'self',
          state: 'active',
          executeIfCount: { operator: '==', value: 2 },
        },
      ] as EffectAction[],
    };

    executeActions(G, ability.actions, 'fixtureET-1', '0');

    expect(G.playerField.hand.length).toBeGreaterThan(0);
    expect(fixtureET.cardsUnder?.length).toBe(0);
    expect(fixtureET.restForDuration).toBe(0); // Should be restanded by executeIfCount
  });
});

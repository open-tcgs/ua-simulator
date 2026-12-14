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

describe('Red Shinji Mechanics', () => {
  it('should place cards under parent and find them', () => {
    const { G } = setupEffectTest();

    const shinji: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'shinji-1',
      name: 'Shinji Ikari',
      cardsUnder: [],
    };

    const rei1: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'rei-1',
      name: 'Rei Ayanami',
      requiredEnergy: 2,
    };
    const rei2: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'rei-2',
      name: 'Rei Ayanami',
      requiredEnergy: 3,
    };

    G.playerField.frontLine = [shinji];
    G.playerField.sidelined = [rei1, rei2];

    // Move rei1 under Shinji
    moveCard(G, 'rei-1', 'under', 'shinji-1');

    expect(shinji.cardsUnder?.length).toBe(1);
    expect(shinji.cardsUnder?.[0].gameCardId).toBe('rei-1');
    expect(G.playerField.sidelined.length).toBe(1);

    // Verify findCardContainer finds it in 'under'
    const container = findCardContainer(G, 'rei-1');
    expect(container?.zone).toBe('under');
    expect(container?.parentCardId).toBe('shinji-1');
  });

  it('uniqueProperty: should restrict picking cards with same requiredEnergy', () => {
    const { G } = setupEffectTest();

    const rei2a: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'rei-2a',
      requiredEnergy: 2,
    };
    const rei2b: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'rei-2b',
      requiredEnergy: 2,
    };
    const rei3: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'rei-3',
      requiredEnergy: 3,
    };

    G.playerField.sidelined = [rei2a, rei2b, rei3];

    const action: EffectAction = {
      type: 'moveToZone',
      target: 'choice',
      destinationZone: 'under',
      restrictions: {
        uniqueProperty: 'requiredEnergy',
        zones: ['sidelined' as const],
      },
      chosenTargets: ['rei-2a'],
    };

    const valid = getValidTargetsForAction(G, action, '0', 'shinji-1');

    expect(valid).toContain('rei-3');
    expect(valid).not.toContain('rei-2b'); // Should be blocked by rei-2a having energy 2
  });

  it('cardsUnderCount condition should work', () => {
    const { G } = setupEffectTest();
    const shinji: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'shinji-1',
      cardsUnder: [
        { ...createTestCard({ color: 'red' }), visibility: 'public' },
        { ...createTestCard({ color: 'red' }), visibility: 'public' },
      ],
    };
    G.playerField.frontLine = [shinji];

    const cond = { type: 'cardsUnderCount', operator: '==', value: 2 } as const;
    expect(query.checkCondition(G, cond, 'shinji-1', '0')).toBe(true);

    const cond2 = { type: 'cardsUnderCount', operator: '==', value: 0 } as const;
    expect(query.checkCondition(G, cond2, 'shinji-1', '0')).toBe(false);
  });

  it('executeIfCount should work with multi-step movement', () => {
    const { G } = setupEffectTest();
    const underCard1 = createTestCard({ color: 'red' });
    const underCard2 = createTestCard({ color: 'red' });
    const shinji: Card = {
      ...createTestCard({ color: 'red' }),
      gameCardId: 'shinji-1',
      restForDuration: 1,
      cardsUnder: [
        { ...underCard1, visibility: 'public' },
        { ...underCard2, visibility: 'public' },
      ],
    };
    G.playerField.frontLine = [shinji];

    const ability = {
      id: 'shinji-ability',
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

    executeActions(G, ability.actions, 'shinji-1', '0');

    expect(G.playerField.hand.length).toBeGreaterThan(0);
    expect(shinji.cardsUnder?.length).toBe(0);
    expect(shinji.restForDuration).toBe(0); // Should be restanded by executeIfCount
  });
});

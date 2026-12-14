import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { projectLegacyResolvedEffects } from '../../attributes/projectLegacyResolvedAttributes';
import {
  buildKeywordRemovalEffect,
  getActiveKeywordRemovalAmount,
  liveKeywordRemovalEffects,
} from './keywordRemoval';
import { syncPassiveStatModifierFieldEffects } from './sync';

describe('keywordRemoval passive field effect', () => {
  it('builds battle-opponent keyword removal effects', () => {
    const source = createTestCard({ gameCardId: 'source' });
    const ability = { id: 'negate', timing: 'continuous' as const, actions: [] };

    expect(
      buildKeywordRemovalEffect(
        source,
        ability,
        { type: 'removeKeyword', target: 'self', keyword: 'damage+' },
        '0',
      ),
    ).toBeNull();
    expect(
      buildKeywordRemovalEffect(
        source,
        ability,
        {
          type: 'removeKeyword',
          target: 'battleOpponent',
          keyword: 'damage+',
          count: 1,
        },
        '0',
      ),
    ).toMatchObject({
      type: 'keywordRemoval',
      keyword: 'damage+',
      count: 1,
      sourceCardId: 'source',
      sourceAbilityId: 'negate',
    });
  });

  it('builds restriction keyword removal for broad opponent targets', () => {
    const source = createTestCard({ gameCardId: 'source' });
    const ability = {
      id: 'strip',
      timing: 'continuous' as const,
      conditions: [{ type: 'zoneCheck', value: 'frontLine' }] as never[],
      actions: [],
    };

    const effect = buildKeywordRemovalEffect(
      source,
      ability,
      {
        type: 'removeKeyword',
        target: 'opponentAll',
        keyword: 'impact',
        restrictions: {
          type: 'character',
          zones: ['frontLine', 'energyLine'],
          targetField: 'opponent',
        },
        duration: 'permanent',
      },
      '0',
    );
    expect(effect).toMatchObject({
      type: 'keywordRemoval',
      keyword: 'impact',
      targetMode: 'restriction',
      targetRestrictions: {
        type: 'character',
        zones: ['frontLine', 'energyLine'],
        targetField: 'opponent',
      },
      sourceCardId: 'source',
      sourceAbilityId: 'strip',
      duration: 'permanent',
    });
  });

  it('defaults zones and opponent field for narrow broad targets', () => {
    const source = createTestCard({ gameCardId: 'source' });
    const ability = { id: 'strip', timing: 'continuous' as const, actions: [] };

    expect(
      buildKeywordRemovalEffect(
        source,
        ability,
        { type: 'removeKeyword', target: 'opponentFrontLine', keyword: 'snipe' },
        '0',
      ),
    ).toMatchObject({
      targetMode: 'restriction',
      targetRestrictions: { targetField: 'opponent', zones: ['frontLine'] },
      duration: 'permanent',
    });
    expect(
      buildKeywordRemovalEffect(
        source,
        ability,
        { type: 'removeKeyword', target: 'opponentEnergyLine', keyword: 'snipe' },
        '0',
      ),
    ).toMatchObject({
      targetMode: 'restriction',
      targetRestrictions: { targetField: 'opponent', zones: ['energyLine'] },
    });
  });

  it('applies broad aura removals at query time and drops them when the source leaves the front line', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'aura-source',
      abilities: [
        {
          id: 'strip',
          timing: 'continuous',
          conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
          actions: [
            {
              type: 'removeKeyword',
              target: 'opponentAll',
              keyword: 'impact',
              count: 1,
              restrictions: {
                type: 'character',
                zones: ['frontLine', 'energyLine'],
                targetField: 'opponent',
              },
              duration: 'permanent',
            },
          ],
        },
      ],
    });
    const oppFront = createTestCard({
      gameCardId: 'opp-front',
      keywords: { impact: { name: 'impact', value: 1 } },
    });
    const oppEnergy = createTestCard({
      gameCardId: 'opp-energy',
      keywords: { impact: { name: 'impact', value: 1 } },
    });
    const ownFront = createTestCard({
      gameCardId: 'own-front',
      keywords: { impact: { name: 'impact', value: 1 } },
    });

    G.playerField.frontLine = [source, ownFront];
    G.playerTwoField.frontLine = [oppFront];
    G.playerTwoField.energyLine = [oppEnergy];

    syncPassiveStatModifierFieldEffects(G, source, '0');

    expect(G.fieldEffects).toEqual([]);
    expect(getActiveKeywordRemovalAmount(G, oppFront, 'impact', '0')).toBe(1);
    expect(getActiveKeywordRemovalAmount(G, oppEnergy, 'impact', '0')).toBe(1);
    expect(getActiveKeywordRemovalAmount(G, oppFront, 'snipe', '0')).toBe(0);
    expect(getActiveKeywordRemovalAmount(G, ownFront, 'impact', '0')).toBe(0);

    // A saved source descriptor and the corresponding live provider are one removal.
    G.fieldEffects = liveKeywordRemovalEffects(G);
    expect(G.fieldEffects).toHaveLength(1);
    expect(getActiveKeywordRemovalAmount(G, oppFront, 'impact', '0')).toBe(1);
    const wire = projectLegacyResolvedEffects(G, '1');
    expect(wire.fieldEffects).toHaveLength(1);
    expect(
      getActiveKeywordRemovalAmount(wire, wire.playerTwoField.frontLine[0], 'impact', '0'),
    ).toBe(1);

    // Source moves to the energy line: zoneCheck gate fails, aura stops.
    G.playerField.frontLine = [ownFront];
    G.playerField.energyLine = [source];
    expect(getActiveKeywordRemovalAmount(G, oppFront, 'impact', '0')).toBe(0);

    // Source leaves the field entirely: aura stops.
    G.playerField.energyLine = [];
    G.playerField.sidelined = [source];
    expect(getActiveKeywordRemovalAmount(G, oppFront, 'impact', '0')).toBe(0);
  });
});

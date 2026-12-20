import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import { getEffectiveRequiredEnergy } from './getEffectiveRequiredEnergy';

function reducerCard(overrides: Parameters<typeof createTestCard>[0] = {}) {
  return createTestCard({
    gameCardId: 'reducer',
    name: 'Reducer',
    color: 'purple',
    requiredEnergy: 8,
    abilities: [
      {
        id: 'reduce-required-energy',
        timing: 'continuous',
        passive: true,
        conditions: [{ type: 'zoneCheck', value: 'hand' }],
        actions: [
          {
            type: 'reduceRequiredEnergy',
            target: 'self',
            dynamicCount: {
              source: 'zoneAggregate',
              zone: 'field',
              baseValue: 0,
              perCount: 1,
              restrictions: { affinity: 'Sample Army' },
            },
          },
        ],
      },
    ],
    ...overrides,
  });
}

function shadowArmy(id: string) {
  return createTestCard({
    gameCardId: id,
    name: id,
    color: 'purple',
    affinities: 'Sample Army',
  });
}

describe('getEffectiveRequiredEnergy required-energy reductions', () => {
  it('reduces a hand card by a filtered field aggregate for UE17BT/SLG-1-022 style text', () => {
    const G = createTestGameState();
    const card = reducerCard({ requiredEnergy: 12 });
    G.playerField.hand = [card];
    G.playerField.frontLine = [shadowArmy('shadow-front-1'), shadowArmy('shadow-front-2')];
    G.playerField.energyLine = [shadowArmy('shadow-energy-1')];

    expect(getEffectiveRequiredEnergy(G, card, '0')).toBe(9);
  });

  it('does not reduce once ordinary zone conditions stop matching', () => {
    const G = createTestGameState();
    const card = reducerCard({
      requiredEnergy: 12,
      abilities: [
        {
          id: 'reduce-while-not-field-or-sideline',
          timing: 'continuous',
          passive: true,
          conditions: [
            { type: 'zoneCheck', value: 'field', operator: '!=' },
            { type: 'zoneCheck', value: 'sidelined', operator: '!=' },
          ],
          actions: [
            {
              type: 'reduceRequiredEnergy',
              target: 'self',
              dynamicCount: {
                source: 'zoneAggregate',
                zone: 'field',
                baseValue: 0,
                perCount: 1,
                restrictions: { affinity: 'Sample Army' },
              },
            },
          ],
        },
      ],
    });
    G.playerField.frontLine = [card, shadowArmy('shadow-front')];

    expect(getEffectiveRequiredEnergy(G, card, '0')).toBe(12);
  });

  it('counts distinct requiredEnergy values in sideline aggregates', () => {
    const G = createTestGameState();
    const card = reducerCard({
      abilities: [
        {
          id: 'distinct-sideline-required-energy',
          timing: 'continuous',
          passive: true,
          conditions: [{ type: 'zoneCheck', value: 'hand' }],
          actions: [
            {
              type: 'reduceRequiredEnergy',
              target: 'self',
              dynamicCount: {
                source: 'zoneAggregate',
                zone: 'sidelined',
                mode: 'distinct',
                distinctBy: 'requiredEnergy',
                baseValue: 0,
                perCount: 1,
              },
            },
          ],
        },
      ],
    });
    G.playerField.hand = [card];
    G.playerField.sidelined = [0, 0, 2, 4].map((requiredEnergy, index) =>
      createTestCard({ gameCardId: `sideline-${index}`, requiredEnergy }),
    );

    expect(getEffectiveRequiredEnergy(G, card, '0')).toBe(5);
  });

  it('supports threshold-gated fixed reductions from aggregate counts', () => {
    const G = createTestGameState();
    const card = reducerCard({
      abilities: [
        {
          id: 'threshold-distinct-sideline-required-energy',
          timing: 'continuous',
          passive: true,
          conditions: [{ type: 'zoneCheck', value: 'hand' }],
          actions: [
            {
              type: 'reduceRequiredEnergy',
              target: 'self',
              dynamicCount: {
                source: 'zoneAggregate',
                zone: 'sidelined',
                mode: 'distinct',
                distinctBy: 'requiredEnergy',
                baseValue: 2,
                perCount: 0,
                countThreshold: { operator: '>=', value: 5 },
              },
            },
          ],
        },
      ],
    });
    G.playerField.hand = [card];
    G.playerField.sidelined = [0, 1, 2, 3].map((requiredEnergy, index) =>
      createTestCard({ gameCardId: `sideline-low-${index}`, requiredEnergy }),
    );
    expect(getEffectiveRequiredEnergy(G, card, '0')).toBe(8);

    G.playerField.sidelined.push(
      createTestCard({ gameCardId: 'sideline-five', requiredEnergy: 4 }),
    );
    expect(getEffectiveRequiredEnergy(G, card, '0')).toBe(6);
  });

  it('respects play-only and raid-only reduction scopes', () => {
    const G = createTestGameState();
    const card = reducerCard({
      abilities: [
        {
          id: 'scoped-reductions',
          timing: 'continuous',
          passive: true,
          conditions: [{ type: 'zoneCheck', value: 'hand' }],
          actions: [
            { type: 'reduceRequiredEnergy', target: 'self', amount: 2, appliesTo: ['play'] },
            { type: 'reduceRequiredEnergy', target: 'self', amount: 3, appliesTo: ['raid'] },
          ],
        },
      ],
    });
    G.playerField.hand = [card];

    expect(getEffectiveRequiredEnergy(G, card, '0', undefined, 'play')).toBe(6);
    expect(getEffectiveRequiredEnergy(G, card, '0', undefined, 'raid')).toBe(5);
  });

  it('supports grouped aggregate reductions and caps at zero', () => {
    const G = createTestGameState();
    const card = reducerCard({
      requiredEnergy: 2,
      abilities: [
        {
          id: 'grouped-sideline-reduction',
          timing: 'continuous',
          passive: true,
          conditions: [{ type: 'zoneCheck', value: 'hand' }],
          actions: [
            {
              type: 'reduceRequiredEnergy',
              target: 'self',
              dynamicCount: {
                source: 'zoneAggregate',
                zone: 'sidelined',
                baseValue: 0,
                perCount: 1,
                groupSize: 5,
              },
            },
          ],
        },
      ],
    });
    G.playerField.hand = [card];
    G.playerField.sidelined = Array.from({ length: 16 }, (_, index) =>
      createTestCard({ gameCardId: `sideline-group-${index}` }),
    );

    expect(getEffectiveRequiredEnergy(G, card, '0')).toBe(0);
  });
});

describe('EX15BT/BLC-4-012 aura pair (targetless field aura)', () => {
  function fixtureBOAura(overrides: Parameters<typeof createTestCard>[0] = {}) {
    return createTestCard({
      gameCardId: 'fixtureBO',
      name: 'SampleBV SampleBW',
      type: 'character',
      color: 'yellow',
      requiredEnergy: 4,
      abilities: [
        {
          id: 'fixtureBO-aura',
          timing: 'continuous',
          passive: true,
          actions: [
            {
              type: 'reduceRequiredEnergy',
              amount: -2,
              restrictions: {
                excludeSource: true,
                targetField: 'self',
                type: 'character',
                zones: ['energyLine', 'frontLine'],
              },
            },
          ],
        },
      ],
      ...overrides,
    });
  }

  it('does not apply a targetless excludeSource aura to its own source card', () => {
    const G = createTestGameState();
    const fixtureBO = fixtureBOAura();
    const ally = createTestCard({ gameCardId: 'ally', type: 'character', requiredEnergy: 3 });
    G.playerField.frontLine = [fixtureBO, ally];

    expect(getEffectiveRequiredEnergy(G, fixtureBO, '0')).toBe(4);
    expect(getEffectiveRequiredEnergy(G, ally, '0')).toBe(5);
  });

  it('does not leak a field-only aura into hand-card evaluation', () => {
    const G = createTestGameState();
    const fixtureBO = fixtureBOAura();
    const handCard = createTestCard({
      gameCardId: 'hand-card',
      type: 'character',
      requiredEnergy: 2,
    });
    G.playerField.frontLine = [fixtureBO];
    G.playerField.hand = [handCard];

    expect(getEffectiveRequiredEnergy(G, handCard, '0')).toBe(2);
  });

  it('applies a duringYourTurn energy aura using the explicit, resolution, or game turn player', () => {
    const G = createTestGameState();
    const fixtureBO = fixtureBOAura({
      abilities: [
        {
          id: 'fixtureBO-during-your-turn-aura',
          timing: 'duringYourTurn',
          passive: true,
          actions: [
            {
              type: 'reduceRequiredEnergy',
              amount: -2,
              restrictions: {
                excludeSource: true,
                targetField: 'self',
                type: 'character',
                zones: ['energyLine', 'frontLine'],
              },
            },
          ],
        },
      ],
    });
    const ally = createTestCard({ gameCardId: 'ally', type: 'character', requiredEnergy: 3 });
    G.playerField.frontLine = [fixtureBO, ally];

    // Explicit owner turn: aura applies (+2 required energy -> 5)
    expect(getEffectiveRequiredEnergy(G, ally, '0', '0')).toBe(5);
    expect(getEffectiveRequiredEnergy(G, fixtureBO, '0', '0')).toBe(4);

    // Explicit opponent turn: aura does NOT apply (-> 3)
    expect(getEffectiveRequiredEnergy(G, ally, '0', '1')).toBe(3);

    // Omitted turnPlayerId with no active turn context: fails closed rather than self-confirming via playerId
    expect(getEffectiveRequiredEnergy(G, ally, '0')).toBe(3);

    G.turnPlayerId = '0';
    expect(getEffectiveRequiredEnergy(G, ally, '0')).toBe(5);
    G.turnPlayerId = '1';
    expect(getEffectiveRequiredEnergy(G, ally, '0')).toBe(3);
    G.turnPlayerId = '0';

    // Active resolution owned by player 0 during player 1's turn: fails closed / uses turnPlayerId '1'
    G.activeResolution = {
      ability: fixtureBO.abilities![0],
      sourceCardId: fixtureBO.gameCardId,
      playerId: '0',
      turnPlayerId: '1',
      phase: 'ITERATING_ACTIONS',
    };
    expect(getEffectiveRequiredEnergy(G, ally, '0')).toBe(3);
  });
});

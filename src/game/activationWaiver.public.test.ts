import { describe, expect, it } from 'vitest';
import { GameTestDriver, createTestCard, createTestField, createTestGameState } from './test';
import type { AbilityCost } from '../types/abilities/cost/schema';
import { GrantCostReplacementActionSchema } from '../types/actions/grantCostReplacement';
import { canActivateAbility } from './effectResolver/queries/canActivateAbility';

const waiver = {
  type: 'grantCostReplacement',
  nextMatchingActivation: true,
  timing: 'activateMain',
  replace: { ap: 1 },
  with: {},
  optional: false,
  restrictions: { targetField: 'self', name: 'Daisy Ogre', color: ['red'] },
};

function setup(ap = 1, restrictions: Record<string, unknown> = {}) {
  const d = new GameTestDriver(
    undefined,
    createTestGameState({
      setupComplete: true,
      playerId: '0',
      stage: 'main',
      playerField: createTestField({ hand: [], deck: [] }),
      playerTwoField: createTestField({ hand: [], deck: [] }),
    }),
  )
    .setTurn('0')
    .setLife('0', 4)
    .setLife('1', 4)
    .updateAvailableAp('0', ap);
  d.addEnergy('0', 1, 'red');
  const action = GrantCostReplacementActionSchema.parse({
    ...waiver,
    restrictions: { ...waiver.restrictions, ...restrictions },
  });
  d.addCard(
    createTestCard({
      abilities: [{ id: 'grant', timing: 'activateMain', actions: [action] }],
    }),
    { id: 'grant', zone: 'frontLine' },
  );
  for (const player of ['0', '1'] as const) {
    for (let i = 0; i < 6; i++) d.addCard(createTestCard(), { zone: 'deck', player });
  }
  return d;
}

function addConsumer(
  d: GameTestDriver,
  id: string,
  cost: AbilityCost,
  zone = 'frontLine',
  name = 'Daisy Ogre',
  color: 'blue' | 'red' = 'red',
) {
  return d.addCard(
    createTestCard({
      name,
      color,
      requiredEnergy: 0,
      apCost: 1,
      abilities: [{ id, timing: 'activateMain', cost, actions: [{ type: 'draw', count: 1 }] }],
    }),
    { id, zone },
  );
}

const grants = (d: GameTestDriver) => d.G.fieldEffects.filter((e) => e.type === 'costReplacement');

describe('next matching activation waiver', () => {
  it('rejects ambiguous grants and arbitrary replacement costs', () => {
    for (const patch of [
      { target: 'self' },
      { optional: true },
      { restrictions: {} },
      { timing: 'onPlayed' },
      { replace: { ap: 2 } },
      { with: { resting: true } },
    ])
      expect(GrantCostReplacementActionSchema.safeParse({ ...waiver, ...patch }).success).toBe(
        false,
      );
  });

  it('admits a later entrant at zero AP without spending on quotes or another activation', async () => {
    const d = setup();
    const later = addConsumer(d, 'later', { ap: 1 }, 'hand');
    const other = addConsumer(d, 'other', { ap: 1 }, 'frontLine', 'Other');
    await d.activateMainAbility('grant');
    await d.playCard(later, 'frontLine');
    expect(d.field('0').apAvailable).toBe(0);
    await expect(d.activateMainAbility(other)).rejects.toThrow();
    const ability = d.findCard(later)!.abilities![0];
    expect(canActivateAbility(d.G, ability, later, '0')).toBe(true);
    expect(grants(d)).toHaveLength(1);
    await d.activateMainAbility(later);
    expect(d.field('0').hand).toHaveLength(1);
    expect(grants(d)).toHaveLength(0);
    expect(d.G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'abilityActivated',
        sourceCardId: later,
        originalCost: { ap: 1 },
      }),
    );
    await expect(d.activateMainAbility(later)).rejects.toThrow();
  });

  it('retains hand payment and spends only when it succeeds', async () => {
    const d = setup(0);
    const source = addConsumer(d, 'pay', {
      ap: 1,
      placeFromHandToSideline: true,
      sidelineCount: 1,
    });
    const payment = d.addCard(createTestCard(), { zone: 'hand' });
    await d.activateMainAbility('grant');
    await d.activateMainAbility(source);
    await d.waitForActivePlayerStage('0', 'pickAbilityTarget');
    await expect(d.confirmAbilityTargets()).rejects.toThrow();
    expect(grants(d)).toHaveLength(1);
    await d.pickTargets([payment]);
    expect(d.isInZone(payment, 'sidelined', '0')).toBe(true);
    expect(grants(d)).toHaveLength(0);
    expect(d.field('0').hand).toHaveLength(1);
  });

  it.each([
    { zones: ['frontLine'] },
    { anyOf: [{ zones: ['frontLine'] }, { zones: ['energyLine'], name: 'Other' }] },
  ])('checks the activation zone and its own branch %j', async (restrictions) => {
    const d = setup(1, restrictions);
    const rear = addConsumer(d, 'rear', { ap: 1 }, 'energyLine');
    const front = addConsumer(d, 'front', { ap: 1 });
    await d.activateMainAbility('grant');
    await d.activateMainAbility(rear);
    expect(d.field('0').apAvailable).toBe(0);
    expect(grants(d)).toHaveLength(1);
    await expect(d.activateMainAbility(rear)).rejects.toThrow();
    await d.activateMainAbility(front);
    expect(grants(d)).toHaveLength(0);
    expect(d.field('0').hand).toHaveLength(2);
  });

  it.each(['no target', 'unaffordable choice', 'accepted'] as const)(
    'charges a deferred optional activation only on payment (%s)',
    async (scenario) => {
      const d = setup(0);
      d.addCard(
        createTestCard({
          name: 'Daisy Ogre',
          color: 'red',
          abilities: [
            {
              id: 'optional',
              timing: 'activateMain',
              optional: true,
              cost: { ap: 1 },
              choices:
                scenario === 'unaffordable choice'
                  ? [
                      {
                        id: 'pay',
                        description: 'Pay to draw',
                        cost: {
                          placeFromHandToSideline: true,
                          discardRestrictions: { zones: ['hand'], targetField: 'self' },
                        },
                        actions: [{ type: 'draw', count: 1 }],
                      },
                    ]
                  : undefined,
              actions:
                scenario === 'unaffordable choice'
                  ? []
                  : [
                      {
                        type: 'sideline',
                        target: 'opponentChoice',
                        restrictions: {
                          type: 'character',
                          targetField: 'opponent',
                          zones: ['frontLine'],
                          minSelection: 1,
                          maxSelection: 1,
                        },
                      },
                    ],
            },
          ],
        }),
        { id: 'optional', zone: 'frontLine' },
      );
      const other = addConsumer(d, 'other', { ap: 1 });
      if (scenario === 'accepted')
        d.addCard(createTestCard(), { id: 'victim', player: '1', zone: 'frontLine' });
      await d.activateMainAbility('grant');
      await d.activateMainAbility('optional');
      if (scenario === 'accepted') {
        expect(d.G.turnHistory.events).toContainEqual(
          expect.objectContaining({
            type: 'abilityActivated',
            sourceCardId: 'optional',
            originalCost: { ap: 1 },
          }),
        );
        await d.pickTargets(['victim']);
        expect(d.isInZone('victim', 'sidelined', '1')).toBe(true);
        await expect(d.activateMainAbility(other)).rejects.toThrow();
      } else {
        expect(d.stage).toBe('main');
        expect(d.G.turnHistory.events).not.toContainEqual(
          expect.objectContaining({ type: 'abilityActivated', sourceCardId: 'optional' }),
        );
        expect(grants(d)).toHaveLength(1);
        await d.activateMainAbility(other);
        expect(d.field('0').hand).toHaveLength(1);
      }
      expect(grants(d)).toHaveLength(0);
    },
  );

  it('preserves unrelated payments and expires after the turn', async () => {
    const d = setup(3);
    const wrong = addConsumer(d, 'blue', { ap: 1 }, 'frontLine', 'Daisy Ogre', 'blue');
    const costly = addConsumer(d, 'two', { ap: 2 });
    const match = addConsumer(d, 'match', { ap: 1 });
    await d.activateMainAbility('grant');
    await d.activateMainAbility(wrong);
    await d.activateMainAbility(costly);
    expect(d.field('0').apAvailable).toBe(0);
    expect(grants(d)).toHaveLength(1);
    await d.advanceTurn('0');
    expect(grants(d)).toHaveLength(0);
    await d.advanceTurn('1');
    const before = d.field('0').apAvailable;
    await d.activateMainAbility(match);
    expect(d.field('0').apAvailable).toBe(before - 1);
  });
});

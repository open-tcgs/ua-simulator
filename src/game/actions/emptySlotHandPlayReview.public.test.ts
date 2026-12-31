import { describe, expect, it } from 'vitest';
import type { PlayCardAction } from '../../types/actions/families';
import type { EffectAction } from '../../types/actions/publicTypes';
import { createTestCard, GameTestDriver } from '../test';

const group: PlayCardAction = {
  type: 'playCard',
  target: 'choice',
  zones: ['hand'],
  playState: 'resting',
  emptySlotsOnly: true,
  restrictions: { minSelection: 2, maxSelection: 2 },
};

function setup(actions: EffectAction[]) {
  const driver = new GameTestDriver();
  driver.setLife('0', 2).setLife('1', 2);
  driver.addCard(
    createTestCard({
      abilities: [{ id: 'play-entrants', timing: 'activateMain', actions }],
    }),
    { id: 'source', zone: 'frontLine' },
  );
  return driver;
}

const capacityModes = [
  'active',
  'resting',
  'line-state',
  'card-override',
  'one-use-grant',
] as const;

function capacityActions(mode: (typeof capacityModes)[number]): EffectAction[] {
  return [
    ...(mode === 'one-use-grant'
      ? [
          {
            type: 'setPlayEntryState',
            affinity: 'Group',
            state: 'active',
            uses: 1,
            duration: 'turn',
          } as const,
        ]
      : []),
    {
      ...group,
      playState: mode === 'active' ? 'active' : 'resting',
      ...(mode === 'line-state' ? { playStateByLine: { frontLine: 'active' } } : {}),
    },
  ];
}

describe('empty-slot staging review regressions', () => {
  const single = { ...group, restrictions: { minSelection: 1, maxSelection: 1 } };

  it('stages a group with When Played suppressed until the final line choice', async () => {
    const driver = setup([{ ...group, triggerOnPlayed: false }]);
    driver.addCard(
      createTestCard({
        abilities: [
          { id: 'draw-on-play', timing: 'onPlayed', actions: [{ type: 'draw', count: 1 }] },
        ],
      }),
      { id: 'first', zone: 'hand' },
    );
    driver.addCard(createTestCard(), { id: 'second', zone: 'hand' });
    driver.addCard(createTestCard(), { id: 'draw-marker', zone: 'deck' });
    await driver.activateMainAbility('source', 'play-entrants');
    await driver.pickTargets(['first', 'second']);
    await driver.pickPlacement('energyLine');

    expect(driver.isInZone('first', 'hand', '0')).toBe(true);
    expect(driver.isInZone('second', 'hand', '0')).toBe(true);
    expect(driver.G.turnHistory.events.filter((event) => event.type === 'playedCard')).toEqual([]);

    await driver.pickPlacement('frontLine');
    expect(driver.isInZone('first', 'energyLine', '0')).toBe(true);
    expect(driver.isInZone('second', 'frontLine', '0')).toBe(true);
    expect(driver.isInZone('draw-marker', 'deck', '0')).toBe(true);
  });

  it('commits separate single-card actions as each line is chosen', async () => {
    const driver = setup([single, single]);
    driver.addCard(createTestCard(), { id: 'first', zone: 'hand' });
    driver.addCard(createTestCard(), { id: 'second', zone: 'hand' });
    await driver.activateMainAbility('source', 'play-entrants');
    await driver.pickTargets(['first']);
    await driver.pickPlacement('energyLine');

    expect(driver.isInZone('first', 'energyLine', '0')).toBe(true);
    expect(driver.isInZone('second', 'hand', '0')).toBe(true);
    await driver.pickTargets(['second']);
    await driver.pickPlacement('frontLine');
    expect(driver.isInZone('second', 'frontLine', '0')).toBe(true);
  });

  it('enforces printed line restrictions for a single entrant through direct placement', async () => {
    const driver = setup([single]);
    driver.addCard(
      createTestCard({
        playRestrictions: [
          {
            zone: 'frontLine',
            conditions: [
              {
                type: 'cardExists',
                targetField: 'self',
                restrictions: { name: 'Required Ally' },
              },
            ],
          },
        ],
      }),
      { id: 'first', zone: 'hand' },
    );
    await driver.activateMainAbility('source', 'play-entrants');
    await driver.pickTargets(['first']);

    expect(driver.G.pendingPlayCard?.validDestinations).toEqual(['energyLine']);
    await expect(driver.selectAndPlayCard('first', 'frontLine')).rejects.toThrow();
    expect(driver.isInZone('first', 'hand', '0')).toBe(true);
    expect(driver.G.turnHistory.events.filter((event) => event.type === 'playedCard')).toEqual([]);
    await driver.selectAndPlayCard('first', 'energyLine');
    expect(driver.isInZone('first', 'energyLine', '0')).toBe(true);
  });

  it.each(['placement', 'direct'] as const)(
    'allows %s when a reserved ally satisfies front-line admission',
    async (entry) => {
      const driver = setup([group]);
      driver.addCard(createTestCard({ name: 'Required Ally' }), { id: 'first', zone: 'hand' });
      driver.addCard(
        createTestCard({
          playRestrictions: [
            {
              zone: 'frontLine',
              conditions: [
                {
                  type: 'cardExists',
                  targetField: 'self',
                  restrictions: { name: 'Required Ally' },
                },
              ],
            },
          ],
        }),
        { id: 'second', zone: 'hand' },
      );
      await driver.activateMainAbility('source', 'play-entrants');
      await driver.pickTargets(['first', 'second']);
      await driver.pickPlacement('energyLine');
      expect(driver.isInZone('first', 'hand', '0')).toBe(true);
      expect(driver.G.pendingPlayCard?.validDestinations).toContain('frontLine');
      if (entry === 'direct') await driver.selectAndPlayCard('second', 'frontLine');
      else await driver.pickPlacement('frontLine');
      expect(driver.isInZone('first', 'energyLine', '0')).toBe(true);
      expect(driver.isInZone('second', 'frontLine', '0')).toBe(true);
    },
  );

  it.each(capacityModes)(
    'offers later lines using the committed entrant state (%s)',
    async (mode) => {
      const driver = setup(capacityActions(mode));
      driver.addCard(createTestCard(), { id: 'front-occupant', zone: 'frontLine' });
      driver.addCard(
        createTestCard({
          restForDuration: 1,
          affinities: 'Group',
          ...(mode === 'card-override'
            ? { playRestrictions: [{ zone: 'frontLine', playState: 'active' }] }
            : {}),
          abilities: [
            {
              id: 'limit-while-active',
              timing: 'continuous',
              actions: [
                {
                  type: 'modifyFrontLineLimit',
                  amount: -1,
                  conditions: [
                    { type: 'cardExists', restrictions: { isSource: true, isResting: false } },
                  ],
                },
              ],
            },
          ],
        }),
        { id: 'first', zone: 'hand' },
      );
      driver.addCard(createTestCard({ affinities: 'Group' }), { id: 'second', zone: 'hand' });

      await driver.activateMainAbility('source', 'play-entrants');
      await driver.pickTargets(['first', 'second']);
      await driver.pickPlacement('frontLine');
      expect(driver.isInZone('first', 'hand', '0')).toBe(true);
      const secondLine = mode === 'resting' ? 'frontLine' : 'energyLine';
      expect(driver.G.pendingPlayCard?.validDestinations).toEqual(
        mode === 'resting' ? ['frontLine', 'energyLine'] : ['energyLine'],
      );
      await driver.pickPlacement(secondLine);
      expect(driver.isInZone('first', 'frontLine', '0')).toBe(true);
      expect(driver.findCard('first')?.restForDuration).toBe(mode === 'resting' ? 1 : 0);
      expect(driver.isInZone('second', secondLine, '0')).toBe(true);
      if (mode === 'one-use-grant') expect(driver.findCard('second')?.restForDuration).toBe(1);
      expect(
        driver.G.turnHistory.events.filter((event) => event.type === 'playedCard'),
      ).toHaveLength(2);
    },
  );

  it('commits a resting entrant that would have closed its front-line slot while active', async () => {
    const driver = setup([group]);
    driver.addCard(createTestCard(), { id: 'front-occupant', zone: 'frontLine' });
    driver.addCard(createTestCard(), { id: 'first', zone: 'hand' });
    driver.addCard(
      createTestCard({
        restForDuration: 0,
        abilities: [
          {
            id: 'limit-while-active',
            timing: 'continuous',
            actions: [
              {
                type: 'modifyFrontLineLimit',
                amount: -1,
                conditions: [
                  { type: 'cardExists', restrictions: { isSource: true, isResting: false } },
                ],
              },
            ],
          },
        ],
      }),
      { id: 'second', zone: 'hand' },
    );

    await driver.activateMainAbility('source', 'play-entrants');
    await driver.pickTargets(['first', 'second']);
    await driver.pickPlacement('frontLine');
    expect(driver.G.pendingPlayCard?.validDestinations).toContain('frontLine');
    await driver.pickPlacement('frontLine');

    expect(driver.isInZone('first', 'frontLine', '0')).toBe(true);
    expect(driver.isInZone('second', 'frontLine', '0')).toBe(true);
    expect(driver.findCard('second')?.restForDuration).toBe(1);
    expect(driver.G.pendingPlayCard).toBeUndefined();
  });
});

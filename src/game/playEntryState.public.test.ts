import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';
import { EffectActionSchema } from '../types/actions/schemas';

const grant = {
  type: 'setPlayEntryState',
  affinity: 'Group',
  state: 'active',
  uses: 1,
  duration: 'turn',
} as const;
function setup(uses: 1 | 'all') {
  const d = new GameTestDriver(undefined, { stage: 'main', turn: 3 });
  d.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  const source = d.addCard(
    createTestCard({
      restForDuration: 0,
      abilities: [
        { id: 'grant', timing: 'activateMain', actions: [{ ...grant, uses }] },
        {
          id: 'play',
          timing: 'activateMain',
          actions: [
            {
              type: 'playCard',
              target: 'choice',
              zones: ['sidelined'],
              playState: 'resting',
              minSelection: 0,
              maxSelection: 1,
              restrictions: { type: 'character' },
            },
          ],
        },
      ],
    }),
    { zone: 'energyLine' },
  );
  const add = (id: string, zone: 'hand' | 'sidelined' = 'hand', affinities = 'Other / Group') =>
    d.addCard(
      createTestCard({ name: id, requiredEnergy: 0, apCost: 1, restForDuration: 1, affinities }),
      { id, zone },
    );
  return { d, source, add };
}

describe('active field entry', () => {
  it('accepts only the two turn-scoped grants', () => {
    expect(EffectActionSchema.parse(grant)).toEqual(grant);
    for (const invalid of [
      { uses: 2 },
      { duration: 'permanent' },
      { affinity: '' },
      { state: 'resting' },
    ])
      expect(EffectActionSchema.safeParse({ ...grant, ...invalid }).success).toBe(false);
  });
  it.each([1, 'all'] as const)(
    'applies %s to committed effect and hand placements',
    async (uses) => {
      const { d, source, add } = setup(uses);
      const first = add('effect', 'sidelined');
      const next = add('hand');
      const wrong = add('other', 'hand', 'Group B');
      await d.activateMainAbility(source, 'grant');
      await d.playCard(wrong, 'frontLine');
      expect(d.findCard(wrong)?.restForDuration).toBe(1);
      await d.activateMainAbility(source, 'play');
      await d.pickTargets([first]);
      expect(d.isInZone(first, 'sidelined', '0')).toBe(true);
      expect(d.findCard(first)?.restForDuration).toBe(1);
      await d.pickPlacement('energyLine');
      expect(d.isInZone(first, 'energyLine', '0')).toBe(true);
      expect(d.findCard(first)?.restForDuration).toBe(0);
      await d.playCard(next, 'frontLine');
      expect(d.isInZone(next, 'frontLine', '0')).toBe(true);
      expect(d.findCard(next)?.restForDuration).toBe(uses === 1 ? 1 : 0);
    },
  );
  it.each([1, 'all'] as const)('expires an unused %s grant before the next turn', async (uses) => {
    const { d, source } = setup(uses);
    const next = d.addCard(createTestCard({ requiredEnergy: 0, affinities: 'Group' }), {
      zone: 'hand',
      player: '1',
    });
    for (let i = 0; i < 4; i++) d.addCard(createTestCard(), { zone: 'deck', player: '1' });
    await d.activateMainAbility(source, 'grant');
    expect(d.G.fieldEffects.some((e) => e.type === 'playEntryState')).toBe(true);
    await d.advanceTurn('0');
    expect(d.G.fieldEffects.some((e) => e.type === 'playEntryState')).toBe(false);
    expect((await d.playCard(next, 'frontLine')).applied).toBe(true);
    expect(d.findCard(next)?.restForDuration).toBe(1);
  });
  it('consumes a matching Raid even if the Raid already readies itself', async () => {
    const { d, source, add } = setup(1);
    const base = d.addCard(createTestCard({ name: 'Base', restForDuration: 1 }), {
      zone: 'frontLine',
    });
    const raid = d.addCard(
      createTestCard({
        affinities: 'Group',
        requiredEnergy: 0,
        raidTargets: ['Base'],
        keywords: { raid: { name: 'raid', value: 1 } },
        abilities: [
          {
            id: 'ready',
            timing: 'onPlayed',
            actions: [{ type: 'switchState', target: 'self', state: 'active' }],
          },
        ],
      }),
      { zone: 'hand' },
    );
    const next = add('late');
    await d.activateMainAbility(source, 'grant');
    expect(d.G.fieldEffects.some((e) => e.type === 'playEntryState')).toBe(true);
    expect((await d.raidCard(raid, base, 'frontLine')).applied).toBe(true);
    expect(d.findCard(raid)?.restForDuration).toBe(0);
    await d.playCard(next, 'frontLine');
    expect(d.findCard(next)?.restForDuration).toBe(1);
    expect(d.G.fieldEffects.some((e) => e.type === 'playEntryState')).toBe(false);
  });
});

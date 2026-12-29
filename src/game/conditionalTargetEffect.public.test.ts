import { describe, expect, it } from 'vitest';
import { GameTestDriver, createTestCard } from './test';
import { CardAbilitySchema, EffectActionSchema } from '../types/actions/schemas';

const restrictions = {
  targetField: 'opponent',
  type: 'character',
  zones: ['frontLine'],
  minSelection: 1,
  maxSelection: 1,
};
const replaceIf = {
  conditions: [
    {
      type: 'cardExists',
      restrictions: { targetField: 'self', zones: ['energyLine'], name: 'Support' },
    },
  ],
  with: 'sideline',
};
const action = {
  type: 'moveToZone',
  target: 'choice',
  restrictions,
  destinationZone: 'hand',
  replaceIf,
};

function setup(eligible: boolean) {
  const d = new GameTestDriver()
    .setTurn('0')
    .setLife('0', 4)
    .setLife('1', 4)
    .updateAvailableAp('0', 3);
  const ability = CardAbilitySchema.parse({
    id: 'conditional',
    timing: 'activateMain',
    actions: [{ type: 'draw', count: 1 }, action, { type: 'draw', count: 1 }],
  });
  d.addCard(createTestCard({ abilities: [ability] }), { id: 'source', zone: 'frontLine' });
  d.addCard(createTestCard({ name: eligible ? 'Support' : 'Other' }), {
    id: 'support',
    zone: 'energyLine',
  });
  for (const id of ['before', 'after']) d.addCard(createTestCard(), { id, zone: 'deck' });
  for (const id of ['chosen', 'decoy'])
    d.addCard(createTestCard(), { id, zone: 'frontLine', player: '1' });
  d.addCard(
    createTestCard({
      abilities: [
        {
          id: 'ward',
          timing: 'continuous',
          actions: [],
          protection: [
            {
              sources: ['ability'],
              actions: ['choose'],
              sourceOwner: 'opponent',
              enforcement: { mode: 'block' },
            },
          ],
        },
      ],
    }),
    { id: 'protected', player: '1', zone: 'frontLine' },
  );
  return d;
}
describe('conditional target effects', () => {
  it('only accepts a supported one-step replacement on a choice', () => {
    expect(EffectActionSchema.safeParse(action).success).toBe(true);
    for (const patch of [
      { target: 'all' },
      { destinationZone: 'deck' },
      { restrictions: { ...restrictions, maxSelection: 2 } },
      { saveResultAs: 'other' },
      { replaceIf: { ...replaceIf, conditions: [] } },
      { replaceIf: { ...replaceIf, with: 'remove' } },
      { replaceIf: { ...replaceIf, target: 'self' } },
    ]) {
      expect(EffectActionSchema.safeParse({ ...action, ...patch }).success).toBe(false);
    }
  });
  it.each([true, false])(
    'keeps one protected selection window and preserves action order (support %s)',
    async (eligible) => {
      const d = setup(eligible);
      const before = d.field('0').hand.length;
      await d.activateMainAbility('source');
      expect(d.field('0').hand).toHaveLength(before + 1);
      expect(d.resolution?.validTargets?.slice().sort()).toEqual(['chosen', 'decoy']);
      expect(d.resolution?.ability?.actions[1].type).toBe(eligible ? 'sideline' : 'moveToZone');
      await d.pickTargets(['chosen']);
      expect(d.isInZone('chosen', eligible ? 'sidelined' : 'hand', '1')).toBe(true);
      expect(d.isInZone('decoy', 'frontLine', '1')).toBe(true);
      expect(d.field('0').hand).toHaveLength(before + 2);
      expect(d.findCard('source')?.abilities?.[0].actions[1].type).toBe('moveToZone');
    },
  );
});

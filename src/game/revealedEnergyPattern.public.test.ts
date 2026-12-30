import { describe, it, expect } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from './test';
import { CardAbilitySchema } from '../types/actions/schemas';
const ability = CardAbilitySchema.parse({
  id: 'pattern',
  timing: 'onPlayed',
  actions: [
    { type: 'lookAtTopDeck', lookId: 'shown', count: 3, visibility: 'reveal' },
    {
      type: 'placeRemainingLookedCards',
      lookId: 'shown',
      destination: 'hand',
      orderMode: 'keep',
      conditions: [
        {
          type: 'revealedEnergyPattern',
          lookId: 'shown',
          count: 3,
          patterns: ['allEqual', 'consecutive'],
        },
      ],
    },
    {
      type: 'moveLookedCards',
      lookId: 'shown',
      destination: 'hand',
      selectionMin: 1,
      selectionMax: 1,
    },
    {
      type: 'placeRemainingLookedCards',
      lookId: 'shown',
      destination: 'bottom',
      orderMode: 'chooseOrder',
    },
  ],
});
async function play(energies: number[]) {
  const d = new GameTestDriver(undefined, { playerField: createTestField({ hand: [], deck: [] }) });
  d.setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  const event = d.addCard(
    createTestCard({ type: 'event', requiredEnergy: 0, abilities: [ability] }),
    { id: 'source', zone: 'hand' },
  );
  for (const [index, requiredEnergy] of energies.entries())
    d.addCard(createTestCard({ requiredEnergy }), { id: 'card-' + index, zone: 'deck' });
  await d.playCard(event, 'frontLine');
  return d;
}
describe('revealed energy pattern through public play', () => {
  it.each([{ values: [1, 2, 3] }, { values: [3, 1, 2] }, { values: [2, 2, 2] }])(
    'automatically adds $values exactly once',
    async ({ values }) => {
      const d = await play([9, ...values]);
      expect(
        d
          .field('0')
          .hand.map((c) => c.gameCardId)
          .sort(),
      ).toEqual(['card-1', 'card-2', 'card-3']);
      expect(d.field('0').deck.map((c) => c.gameCardId)).toEqual(['card-0']);
      expect(
        d.G.turnHistory.events
          .flatMap((e) => (e.type === 'reveal' && e.cardId !== 'source' ? [e.cardId] : []))
          .sort(),
      ).toEqual(['card-1', 'card-2', 'card-3']);
      expect(d.stage).toBe('main');
    },
  );
  it('does not upgrade a short reveal even when its two costs match', async () => {
    const d = await play([2, 2]);
    expect(d.getDeckWindowCardIds()).toEqual(['card-1', 'card-0']);
    await d.orderDeck([], ['card-1'], 'bottom');
    if (d.stage === 'orderDeckCards') await d.orderDeck(['card-0'], [], 'bottom');
    expect(d.isInZone('card-1', 'hand', '0')).toBe(true);
    expect(d.isInZone('card-0', 'deck', '0')).toBe(true);
  });
  it('takes one, bottom-orders the rest and rejects taking two when a number repeats', async () => {
    const d = await play([9, 1, 1, 3]);
    expect(d.getDeckWindowCardIds()).toHaveLength(3);
    await expect(d.orderDeck([], ['card-1', 'card-2'], 'bottom')).rejects.toThrow();
    await d.orderDeck([], ['card-2'], 'bottom');
    await d.orderDeck(['card-1', 'card-3'], [], 'bottom');
    expect(d.field('0').hand.map((c) => c.gameCardId)).toEqual(['card-2']);
    expect(d.field('0').deck.map((c) => c.gameCardId)).toEqual(['card-1', 'card-3', 'card-0']);
  });
});

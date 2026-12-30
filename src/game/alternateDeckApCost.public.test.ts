import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from './test';
import { createTestGameState } from './test/factories';
import { checkCardMatch } from './effectResolver/queries/checkCardMatch';
import { CardAbilitySchema } from '../types/actions/schemas';
const one = { apMin: 1, apMax: 1 };
const candidate = () =>
  createTestCard({ gameCardId: 'candidate', apCost: 2, alternateDeckApCost: 1, requiredEnergy: 0 });
describe('alternate AP for deck restrictions', () => {
  it('matches both bounds against the same cost, preserving the printed alternative', () => {
    const G = createTestGameState();
    const card = candidate();
    G.playerField.deck.push(card);
    expect(checkCardMatch(card, one, { G })).toBe(true);
    expect(checkCardMatch(card, { apMin: 2, apMax: 2 }, { G })).toBe(true);
    expect(checkCardMatch(card, { apMin: 2, apMax: 1 }, { G })).toBe(false);
    expect(checkCardMatch(card, one)).toBe(false);
  });
  it.each(['hand', 'frontLine', 'sidelined', 'life'] as const)(
    'ignores the alternate cost in %s',
    (zone) => {
      const G = createTestGameState();
      const card = candidate();
      G.playerField[zone].push(card);
      expect(checkCardMatch(card, one, { G })).toBe(false);
      expect(checkCardMatch(card, { apMin: 2 }, { G })).toBe(true);
    },
  );
  it.each([true, false])(
    'uses the alternate value only for selection with ignoreAp=%s',
    async (ignoreAp) => {
      const d = new GameTestDriver(undefined, {
        playerField: createTestField({ hand: [], deck: [] }),
      });
      d.setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
      const source = d.addCard(
        createTestCard({
          type: 'event',
          apCost: 1,
          requiredEnergy: 0,
          abilities: [
            CardAbilitySchema.parse({
              id: 'look',
              timing: 'onPlayed',
              actions: [
                { type: 'lookAtTopDeck', lookId: 'look', count: 1, visibility: 'reveal' },
                {
                  type: 'playLookedCards',
                  lookId: 'look',
                  selectionMin: 0,
                  selectionMax: 1,
                  holdForDisposition: true,
                  paySelectedCardCost: true,
                  restrictions: { ...one, ignoreAp },
                },
                { type: 'placeRemainingLookedCards', lookId: 'look', destination: 'hand' },
              ],
            }),
          ],
        }),
        { id: 'source', zone: 'hand' },
      );
      d.addCard(createTestCard(), { id: 'filler', zone: 'deck' });
      const used = d.addCard(candidate(), { id: 'candidate', zone: 'deck' });
      await d.playCard(source, 'frontLine');
      await d.orderDeck([], [used], 'top');
      await d.resolveLookedCardPlay('look', used, undefined, { disposition: 'play' });
      await d.pickPlacement('frontLine');
      expect(
        d.G.turnHistory.events.find((e) => e.type === 'playedCard' && e.cardId === used),
      ).toMatchObject({ originalSourceZone: 'deck', apCostPaid: ignoreAp ? 0 : 2 });
      expect(d.field('0').apAvailable).toBe(ignoreAp ? 2 : 0);
    },
  );
});

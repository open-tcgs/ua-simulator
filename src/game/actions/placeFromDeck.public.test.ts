import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from '../test';
import { CardAbilitySchema } from '../../types/actions/schemas';
import type { GameState } from '../../types/gameState/state';
import { testGame } from '../test/testGame';

describe('blind Deck placement public path', () => {
  it.each([
    { sourceEdge: 'bottom', moved: 'bottom', kept: 'top' },
    { sourceEdge: undefined, moved: 'top', kept: 'bottom' },
  ] as const)(
    'offers only the milled $moved card for recovery',
    async ({ sourceEdge, moved, kept }) => {
      const driver = new GameTestDriver(undefined, {
        playerField: createTestField({ hand: [], deck: [], sidelined: [] }),
      });
      driver.setTurn('0').setLife('0', 5).setLife('1', 5);
      const ability = CardAbilitySchema.parse({
        id: 'blind-mill-and-recover',
        timing: 'activateMain',
        actions: [
          {
            type: 'placeFromDeck',
            count: 1,
            destinationZone: 'sidelined',
            ...(sourceEdge ? { sourceEdge } : {}),
            saveResultAs: 'milled',
          },
          {
            type: 'moveToZone',
            target: 'choice',
            minSelection: 0,
            maxSelection: 1,
            restrictions: { zones: ['sidelined'], savedResultKey: 'milled', hasAnyAffinity: false },
            destinationZone: 'hand',
          },
        ],
      });
      const source = driver.addCard(createTestCard({ abilities: [ability] }), {
        id: 'source',
        zone: 'frontLine',
      });
      for (const id of ['bottom', 'top']) {
        driver.addCard(createTestCard({ visibility: 'hidden' }), { id, zone: 'deck' });
      }
      driver.addCard(createTestCard(), { id: 'decoy', zone: 'sidelined' });

      await driver.apply();
      for (const playerID of ['0', '1']) {
        const view: GameState = testGame.playerView!({ G: driver.G, ctx: driver.ctx, playerID });
        expect(view.playerField.deck.map((card) => card.visibility)).toEqual(['hidden', 'hidden']);
      }

      await driver.activateMainAbility(source, ability.id);
      expect(driver.resolution?.validTargets).toEqual([moved]);
      expect(driver.resolution?.deckWindows).toBeUndefined();
      expect(driver.G.turnHistory.events).not.toContainEqual(
        expect.objectContaining({ type: 'reveal' }),
      );
      expect(driver.G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'movedToZone',
          cardId: moved,
          from: 'deck',
          to: 'sidelined',
        }),
      );
      for (const playerID of ['0', '1']) {
        const view: GameState = testGame.playerView!({ G: driver.G, ctx: driver.ctx, playerID });
        expect(view.playerField.deck.map((card) => card.visibility)).toEqual(['hidden']);
        expect(view.playerField.sidelined).toContainEqual(
          expect.objectContaining({ gameCardId: moved, visibility: 'public' }),
        );
      }

      await driver.pickTargets([moved]);
      expect(driver.field('0').hand.map((card) => card.gameCardId)).toEqual([moved]);
      expect(driver.field('0').deck.map((card) => card.gameCardId)).toEqual([kept]);
      expect(driver.field('0').sidelined.map((card) => card.gameCardId)).toEqual(['decoy']);
    },
  );
});
